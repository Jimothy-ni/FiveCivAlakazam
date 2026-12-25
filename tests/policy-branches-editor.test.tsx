// @vitest-environment jsdom
/**
 * A change to a game policy branch opens
 * with its three tabs (Basics, Closing other branches, Computer players), its
 * groups on them, and the list "Opening it closes these branches".
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import type { TweakComponent } from '../src/core/types';
import { click, mountApp, unmountAll } from './support/renderer';

afterEach(() => unmountAll());

async function open(type: string, patch: Partial<TweakComponent> = {}, others: TweakComponent[] = []) {
  const t: TweakComponent = { ...newTweak('Branch change'), name: 'Branch change', area: 'policyBranch', row: { existing: type }, ...patch };
  const p = newProject('Branches', 'B');
  p.components.push(...others, t);
  const c = await mountApp(p);
  await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Branch change'))!);
  return c;
}
const tabNames = (c: HTMLElement) => Array.from(c.querySelectorAll('.editor [role=tab]')).map((t) => t.textContent?.trim());
const onTab = async (c: HTMLElement, name: string) => {
  await click(Array.from(c.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith(name))!);
  return c.querySelector('.editor')!.textContent ?? '';
};

describe('a change to a game policy branch on screen', () => {
  it('opens on the area with its three tabs and no More settings', async () => {
    const c = await open('POLICY_BRANCH_TRADITION');
    const names = tabNames(c);
    expect(names.some((n) => n?.startsWith('Basics'))).toBe(true);
    expect(names.some((n) => n?.startsWith('Closing other branches'))).toBe(true);
    expect(names.some((n) => n?.startsWith('Computer players'))).toBe(true);
    expect(names.some((n) => n?.startsWith('More settings'))).toBe(false);
    // The area and the row picked: the two pickers above the tabs.
    // A short list is a select, a long one a searchable box showing the choice's words.
    const picked = (key: string) => {
      const s = c.querySelector<HTMLSelectElement>(`.editor [data-field="${key}"] select`);
      return s ? s.options[s.selectedIndex]!.textContent : c.querySelector<HTMLInputElement>(`.editor [data-field="${key}"] input`)?.value;
    };
    expect(picked('area')).toBe('Policy branch or ideology');
    expect(picked('row')).toBe('Tradition');
  });

  it('Basics holds the era, the free policies and the opening and finishing bonus', async () => {
    const c = await open('POLICY_BRANCH_TRADITION');
    const basics = await onTab(c, 'Basics');
    for (const words of ['Opening it', 'Era needed', 'Free policies for the first to open it', 'Opening and finishing bonus', 'Finishing bonus']) expect(basics, words).toContain(words);
  });

  it('Closing other branches holds the list and the computer players setting; Computer players the four conditions', async () => {
    const c = await open('POLICY_BRANCH_TRADITION', { lists: { PolicyBranch_Disables: { added: [{ PolicyBranchDisable: 'POLICY_BRANCH_LIBERTY' }] } } });
    const closes = await onTab(c, 'Closing other branches');
    expect(closes).toContain('Opening it closes these branches');
    expect(closes).toContain('Liberty');
    expect(closes).toContain('Computer players open only one of these');
    const ai = await onTab(c, 'Computer players');
    for (const words of ['Religion is switched off', 'Policies are switched off', 'There are no city-states', 'Science is switched off']) expect(ai, words).toContain(words);
  });

  it('shows, without editing them, the rows another change writes for it both ways', async () => {
    const tradition: TweakComponent = {
      ...newTweak('Old ways'),
      name: 'Old ways',
      area: 'policyBranch',
      row: { existing: 'POLICY_BRANCH_TRADITION' },
      lists: { PolicyBranch_Disables: { added: [{ PolicyBranchDisable: 'POLICY_BRANCH_LIBERTY' }] } },
    };
    const c = await open('POLICY_BRANCH_LIBERTY', {}, [tradition]);
    await onTab(c, 'Closing other branches');
    const note = c.querySelector('.editor [data-mirrored="PolicyBranch_Disables"]');
    expect(note?.textContent).toContain('Also here, set by “Old ways”: Tradition');
  });
});
