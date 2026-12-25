// @vitest-environment jsdom
import { useEffect, useLayoutEffect } from 'react';
import { expect, it } from 'vitest';
import { newProject } from '../src/core/factory';
import { RuleBrowser } from '../src/renderer/src/RuleBrowser';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { Tabs } from '../src/renderer/src/ui';
import { buttonByText, click, render, typeInto } from './support/renderer';

it('keeps the focus in the topics while they are gone through, and alone while editing; a link to a topic leads to its heading', async () => {
  const project = newProject('Navigation', 'Builder');
  function Rules() {
    const { state, dispatch } = useAppState();
    useEffect(() => { dispatch({ type: 'loadProject', projectDir: '/demo', project }); }, [dispatch]);
    return state.project ? <RuleBrowser /> : null;
  }
  const app = await render(<StateProvider><Rules /></StateProvider>);
  const press = (name: RegExp) => click(buttonByText(app, name)!);
  await press(/^Gain experience/);
  const heading = () => app.querySelector('.fc-rule-browser h2');
  // Beside the boxes: the arrow keys go on from here, and Tab leads to the boxes. The heading is read out as it changes.
  expect(document.activeElement).toBe(buttonByText(app, /^Gain experience/));
  expect(heading()!.getAttribute('aria-live')).toBe('polite');
  const input = app.querySelector<HTMLInputElement>('[data-rule] input')!;
  input.focus();
  await typeInto(input, '12');
  expect(document.activeElement === input).toBe(true);
  for (const name of [/^Changed rules/, /^Choose game defaults/, /^A few to start with/]) {
    await press(name);
    expect(document.activeElement).toBe(buttonByText(app, name));
  }
  await typeInto(app.querySelector<HTMLInputElement>('.fc-rule-search input')!, 'golden age length');
  await click(app.querySelector('.fc-rule-boxes [data-rule] .rj-text-btn')!);
  expect(document.activeElement === heading()).toBe(true);
});

it('makes the remembered tab available before the first frame can focus a different tab', async () => {
  function ReturningEditor() {
    useLayoutEffect(() => {
      document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    }, []);
    const tabs = ['Basics', 'Abilities'].map(id => ({ id, label: id, render: () => null }));
    return <Tabs tabs={tabs} goTo={{ tab: 'Abilities' }} />;
  }
  await render(<ReturningEditor />);
  expect(document.activeElement?.textContent).toBe('Abilities');
  expect(document.activeElement?.getAttribute('aria-selected')).toBe('true');
});

it('a rule’s box refuses what the game cannot take, says so, and leaves the number alone while it is typed', async () => {
  const project = newProject('Limits', 'Builder');
  let saved: unknown;
  function Rules() {
    const { state, dispatch } = useAppState();
    useEffect(() => { dispatch({ type: 'loadProject', projectDir: '/demo', project }); }, [dispatch]);
    saved = state.project?.components.flatMap((c) => Object.values((c as { columns: Record<string, unknown> }).columns));
    return state.project ? <RuleBrowser initialRule="PLOT_VISIBILITY_RANGE" /> : null;
  }
  const app = await render(<StateProvider><Rules /></StateProvider>);
  const input = app.querySelector<HTMLInputElement>('[data-rule="PLOT_VISIBILITY_RANGE"] input')!;
  expect(input.max).toBe('10');
  input.focus();
  await typeInto(input, '11');
  expect(input.value).toBe('11');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(app.querySelector('[data-rule="PLOT_VISIBILITY_RANGE"]')!.textContent).toContain('Not saved: a whole number of 10 or less.');
  expect(saved).toEqual([]);
  await typeInto(input, '4');
  expect(saved).toEqual([4]);
});
