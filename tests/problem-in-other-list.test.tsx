// @vitest-environment jsdom
/** A problem about an empty list of a changed game item: the list shows in "Its other lists", and "Go to" lands in it. */
import { expect, it } from 'vitest';
import React, { act, useEffect } from 'react';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { click, fakeFiveCam, render } from './support/renderer';
import { newProject, newTweak } from '../src/core/factory';

function Open({ id }: { id: string }) {
  const { state, dispatch } = useAppState();
  const loaded = state.project !== null;
  useEffect(() => {
    if (loaded) dispatch({ type: 'select', selection: id });
  }, [loaded, id, dispatch]);
  return null;
}
const pause = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

it('leads to a list the game’s item has no rows in', async () => {
  const project = newProject('Test', 'D');
  const change = newTweak('Pickable');
  change.area = 'promotion';
  change.row = { existing: 'PROMOTION_EXTRA_MOVES_I' };
  change.columns = { CannotBeChosen: 0 };
  project.components.push(change);
  fakeFiveCam(project);
  const c = await render(React.createElement(StateProvider, null, React.createElement(App), React.createElement(Open, { id: change.id })));
  await pause(0);
  const line = Array.from(c.querySelectorAll('.editor .fc-problems li')).find((li) => li.textContent?.includes('no kind of unit can take it'))!;
  await click(Array.from(line.querySelectorAll('button')).find((b) => b.textContent === 'Go to')!);
  const landed = () => document.activeElement?.closest('[data-field="UnitPromotions_UnitCombats"]');
  for (let i = 0; i < 100 && !landed(); i++) await pause(10);
  expect(landed()).toBeTruthy();
});
