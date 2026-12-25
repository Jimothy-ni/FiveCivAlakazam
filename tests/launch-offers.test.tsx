// @vitest-environment jsdom
/**
 * In the window: a project offered by a second launch that cannot be read says so on the
 * Welcome page; and when telling the main process the offered project was taken fails once, the
 * next save asks again instead of failing for good with the old answer.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newProject } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { mountApp, typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const settle = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const ctrlS = () =>
  act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
  });

describe('offers from launches', () => {
  it('a second launch whose project cannot be read is reported on the Welcome page', async () => {
    let offered: (() => void) | null = null;
    const initialProject = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('The project file is damaged.'));
    const c = await mountApp(null, {
      initialProject,
      onProjectOffered: (h) => {
        offered = h;
        return () => undefined;
      },
    });
    await act(async () => offered!());
    await settle();
    expect(c.textContent).toMatch(/The project could not be opened/);
  });

  it('a failed confirmation is asked again by the next save', async () => {
    const confirmProject = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(undefined);
    const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
    const c = await mountApp(newProject('Saga', 'T'), { confirmProject, saveProject });
    await settle();
    expect(confirmProject).toHaveBeenCalledTimes(1);
    const name = c.querySelector<HTMLInputElement>('.editor input[type=text]')!;
    await act(async () => name.focus());
    await typeInto(name, 'X');
    await ctrlS();
    await settle(700);
    expect(confirmProject).toHaveBeenCalledTimes(2);
    expect(saveProject).toHaveBeenCalled();
  });
});
