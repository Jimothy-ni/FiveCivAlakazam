// @vitest-environment jsdom
/** A mod id that is missing or damaged cannot be typed: Mod properties offers a new one, and says what that means. */
import { afterEach, describe, expect, it } from 'vitest';
import { click, mountApp, unmountAll, waitForFrame } from './support/renderer';
import { newProject } from '../src/core/factory';
import { isModId, validateProject } from '../src/core/validate';

afterEach(unmountAll);

const button = (root: Element, words: string) => [...root.querySelectorAll<HTMLElement>('button, summary, a')].find((b) => b.textContent?.trim().startsWith(words));

async function advanced(guid: string | undefined) {
  const project = newProject('Lost', 'A');
  if (guid === undefined) delete (project.properties as { guid?: string }).guid;
  else project.properties.guid = guid;
  const c = await mountApp(project);
  await waitForFrame();
  await click(button(c, 'Mod properties')!);
  await waitForFrame();
  const fold = button(c, 'Advanced')!;
  if (!(fold.closest('details') as HTMLDetailsElement | null)?.open) await click(fold);
  await waitForFrame();
  return c;
}
const id = (c: Element) => c.querySelector<HTMLInputElement>('[data-field="guid"] input')!.value;

describe('a mod id the game cannot use', () => {
  for (const [what, guid] of [['missing', undefined], ['damaged', '{A1B2C3D4-1234']] as const) {
    it(`${what}: a button makes a new one, after saying what a new one means`, async () => {
      const c = await advanced(guid);
      expect(c.textContent).toMatch(/takes this for a different mod: games saved with the old one/);
      await click(button(c, 'Make a new mod id')!);
      await waitForFrame();
      expect(isModId(id(c))).toBe(true);
      expect(button(c, 'Make a new mod id')).toBeUndefined();
    });
  }

  it('a good one is left alone', async () => {
    const c = await advanced(newProject('X', 'Y').properties.guid);
    expect(button(c, 'Make a new mod id')).toBeUndefined();
  });

  it('the check names the button', () => {
    const project = newProject('Lost', 'A');
    project.properties.guid = 'nonsense';
    expect(validateProject(project).find((i) => i.field === 'guid')?.message).toMatch(/press “Make a new mod id”/);
  });
});
