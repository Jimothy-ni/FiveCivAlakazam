// @vitest-environment jsdom
/**
 * A value still being typed (a box that saves when typing ends: tiles per move; a three-digit hex
 * colour) was left out by Ctrl+S, Ctrl+E and closing, which read the project without it. Each now takes the focused
 * box's valid value first, and keeps the box focused.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newCivilization, newTweak } from '../src/core/factory';
import type { CivilizationComponent, ModProject, TweakComponent } from '../src/core/types';
import { field, mountOn, tab, tabNames } from './support/clonedEditor';
import { typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const road = (): TweakComponent => ({ ...newTweak('Road changes'), name: 'Road changes', area: 'route', row: { existing: 'ROUTE_ROAD' }, columns: {} });
const key = (k: string) =>
  act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 40));
  });

async function typedMovement(bridge = {}) {
  const mounted = await mountOn([road()], 'Road changes', bridge);
  const input = field(mounted.c, 'Movement')!.querySelector<HTMLInputElement>('input')!;
  await act(async () => input.focus());
  await typeInto(input, '3');
  return { ...mounted, input };
}

describe('shortcuts and closing take the value still being typed', () => {
  it('Ctrl+S saves a valid tiles-per-move value with the box still focused', async () => {
    const { saveProject, input } = await typedMovement();
    await key('s');
    expect(saveProject.mock.calls.at(-1)?.[1].components[0]?.columns.Movement).toBe(20);
    expect(document.activeElement).toBe(input);
  });

  it('Ctrl+E exports it', async () => {
    const exportMod = vi.fn(() => Promise.resolve(null));
    await typedMovement({ exportMod });
    await key('e');
    expect(exportMod).toHaveBeenCalled();
    const project = (exportMod.mock.calls.at(-1) as unknown as [string, ModProject])[1];
    expect((project.components[0] as TweakComponent).columns.Movement).toBe(20);
  });

  it('closing the window saves it', async () => {
    let onClose: (() => Promise<boolean>) | null = null;
    const { saveProject } = await typedMovement({
      onCloseRequest: (h: () => Promise<boolean>) => {
        onClose = h;
        return () => undefined;
      },
    });
    let ok = false;
    await act(async () => {
      ok = await onClose!();
    });
    expect(ok).toBe(true);
    expect(saveProject.mock.calls.at(-1)?.[1].components[0]?.columns.Movement).toBe(20);
  });

  it('Ctrl+S saves a three-digit hex colour', async () => {
    const civ = newCivilization('Atlantis') as CivilizationComponent;
    const { c, saveProject } = await mountOn([civ], 'Atlantis');
    for (const name of tabNames(c)) {
      if (field(c, 'ext.primaryColor')) break;
      await tab(c, name!);
    }
    const hex = field(c, 'ext.primaryColor')!.querySelector<HTMLInputElement>('input.rj-hex')!;
    await act(async () => hex.focus());
    await typeInto(hex, '#f00');
    await key('s');
    const saved = saveProject.mock.calls.at(-1)?.[1].components[0] as CivilizationComponent;
    expect(saved.ext.primaryColor).toEqual(expect.objectContaining({ r: 255, g: 0, b: 0 }));
  });
});
