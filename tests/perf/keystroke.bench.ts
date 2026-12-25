// @vitest-environment jsdom
/**
 * What a keystroke costs in the whole app, for `npm run benchmark`. The unique ability with every fold open is the
 * heaviest editor; Mod properties of the same project is its baseline (the same analysis runs after each). A keystroke
 * in the ability should stay under 20 ms, or under twice the baseline on a slow machine: it took 60 ms when each one
 * touched the attributes of every box. tests/shell-render-cost.test.tsx counts those writes, so that a return of it
 * fails `npm test` without a clock.
 */

import { act } from 'react';
import { bench, describe } from 'vitest';
import { unmountAll } from '../support/renderer';
import { mountStarter, openAbility } from './abilityEditor';

describe('a keystroke', () => {
  let box: HTMLInputElement;
  let n = 0;
  const type = async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(box, `Name ${n++ % 10}`);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  bench('in Mod properties (the baseline)', type, {
    setup: async () => {
      await unmountAll();
      box = (await mountStarter()).modName;
    },
  });
  bench('in the unique ability, every fold open', type, {
    setup: async () => {
      await unmountAll();
      box = await openAbility((await mountStarter()).app);
    },
    teardown: unmountAll,
  });
});
