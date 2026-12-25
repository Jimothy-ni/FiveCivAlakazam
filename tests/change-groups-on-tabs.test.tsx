// @vitest-environment jsdom
/**
 * A change to a terrain, feature,
 * specialist or build action puts its groups on the tabs they name (Basics,
 * Where and when), not in "More settings" (tableFields.ts tabOf: an editor's
 * own tab counts, as these tables list no tabs of their own).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import type { TweakComponent, TweakTarget } from '../src/core/types';
import { click, mountApp, unmountAll } from './support/renderer';

afterEach(() => unmountAll());

async function open(target: TweakTarget, type: string) {
  const t: TweakComponent = { ...newTweak('Land change'), name: 'Land change', area: target, row: { existing: type } };
  const p = newProject('Tabs', 'T');
  p.components.push(t);
  const c = await mountApp(p);
  await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Land change'))!);
  return c;
}
const tabNames = (c: HTMLElement) => Array.from(c.querySelectorAll('.editor [role=tab]')).map((t) => t.textContent?.trim());
const onTab = async (c: HTMLElement, name: string) => {
  const single = c.querySelector('.editor h2.fc-only-section');
  if (single) {
    expect(tabNames(c)).toEqual([]);
    expect(single.textContent?.trim()).toBe(name);
  } else {
    await click(Array.from(c.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith(name))!);
  }
  return c.querySelector('.editor')!.textContent ?? '';
};

describe('groups of a change land on their tabs', () => {
  it('terrain: its settings on Basics, no More settings tab', async () => {
    const c = await open('terrain', 'TERRAIN_GRASS');
    expect(tabNames(c)).not.toContain('More settings');
    const basics = await onTab(c, 'Basics');
    for (const words of ['Moving and fighting on it', 'Cities and building', 'Sight']) expect(basics, words).toContain(words);
  });

  it('feature: its rules on Basics, map placement on Where and when', async () => {
    const c = await open('feature', 'FEATURE_FOREST');
    expect(await onTab(c, 'Basics')).toContain('The tile it is on');
    expect(await onTab(c, 'Where and when')).toContain('Where a new map places it');
  });

  it('specialist and build action: their groups on Basics', async () => {
    const s = await open('specialist', 'SPECIALIST_SCIENTIST');
    expect(await onTab(s, 'Basics')).toContain('Great Person and training');
    await unmountAll();
    const b = await open('build', 'BUILD_FARM');
    expect(await onTab(b, 'Basics')).toContain('Who can do it, and when');
  });
});
