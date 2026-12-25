// @vitest-environment jsdom
/**
 * Keys of two parts that are no column. The exact-key guard (every field a tab declares is a control keyed exactly by
 * it) is in tests/surface-reach-goto.test.tsx; the case-sensitive selectors of the test setup in
 * tests/test-setup-selectors.test.tsx.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModComponent } from '../src/core/types';
import { mountOn, field } from './support/clonedEditor';
import { unmountAll } from './support/renderer';
import { focusField } from '../src/renderer/src/editors/shared/widgets';

afterEach(() => unmountAll());

const issuesOf = (c: ModComponent) => {
  const p = newProject('R', 'T');
  p.components.push(c);
  return validateProject(p).filter((i) => i.componentId === c.id);
};

describe('"Start with no copied effects" has its key', () => {
  it('the switch is keyed row.noCopiedEffects, and "Go to" focuses it, not "Based on"', async () => {
    const { c } = await mountOn([newUnit('Raider')], 'Raider');
    expect(field(c, 'row.noCopiedEffects')).not.toBeNull();
    focusField('row.noCopiedEffects');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 200));
    });
    const toggle = field(c, 'row.noCopiedEffects')!.querySelector('[role=switch]')!;
    expect(document.activeElement).toBe(toggle);
    expect(document.getElementById(toggle.getAttribute('aria-labelledby')!)?.textContent).toBe('Start with no copied effects');
    expect(document.getElementById(toggle.getAttribute('aria-describedby')!)?.textContent).toBeTruthy();
  });
});

describe('a new leader’s columns are keyed by their table', () => {
  it('a setting the Leaders table does not have, and one the app writes itself, name Leaders.<column>', () => {
    const civ = newCivilization('Atlantis');
    civ.ext.leader.columns = { ...civ.ext.leader.columns, NotAColumn: 1, Description: 'TXT_KEY_X' };
    const fields = issuesOf(civ).map((i) => i.field);
    expect(fields).toContain('Leaders.NotAColumn');
    expect(fields).toContain('Leaders.Description');
    expect(fields).not.toContain('NotAColumn');
    expect(fields).not.toContain('Description');
  });
});
