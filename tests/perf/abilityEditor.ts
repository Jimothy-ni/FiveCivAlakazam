/**
 * The heaviest editor there is: a civilization's unique ability with every fold open. Shared by the keystroke benchmark
 * (keystroke.bench.ts) and the test that counts what a keystroke there writes (tests/shell-render-cost.test.tsx).
 */

import { civilizationStarter } from '../support/starter';
import { act } from 'react';
import { newProject } from '../../src/core/factory';
import { buttonByText, click, mountApp } from '../support/renderer';

/** The whole app, on Mod properties of a project with one starter civilization. */
export async function mountStarter(): Promise<{ app: HTMLElement; modName: HTMLInputElement }> {
  const p = newProject('P', 'T');
  p.components.push(...civilizationStarter('Folk'));
  const app = await mountApp(p);
  return { app, modName: app.querySelector('main input[type=text]') as HTMLInputElement };
}

/** Go to the civilization's unique ability and open every fold; returns the box of its name. */
export async function openAbility(app: HTMLElement): Promise<HTMLInputElement> {
  await click(buttonByText(app.querySelector('.fc-side')!, /Folk/)!);
  await click(Array.from(app.querySelectorAll('.editor [role=tab]')).find((t) => /Unique ability/.test(t.textContent!))!);
  for (let k = 0; k < 6; k++) {
    const closed = Array.from(app.querySelectorAll<HTMLDetailsElement>('.editor details:not([open])'));
    if (!closed.length) break;
    await act(async () => {
      for (const d of closed) {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      }
    });
  }
  return app.querySelector('.editor-tabpanel [data-field="ext.ability.name"] input') as HTMLInputElement;
}
