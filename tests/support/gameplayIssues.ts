/**
 * The problems of a project's effects during play (core/gameplay.ts), as validation gives them: the rule registry's
 * `civilization.effectsDuringPlay` (validate/itemRules.ts), keyed `ext.gameplayRules` and `ext.gameplayRules.<kind>.<input>`.
 */
import { validateProject } from '../../src/core/validate';
import type { ModProject, ValidationIssue } from '../../src/core/types';

export function gameplayIssues(project: ModProject): ValidationIssue[] {
  return validateProject(project).filter((i) => typeof i.field === 'string' && i.field.startsWith('ext.gameplayRules'));
}

/** Open a civilization's "Effects during play" fold (closed while it holds none) and return its controls. */
export async function openEffects(root: ParentNode): Promise<Element> {
  const { act } = await import('react');
  const holder = root.querySelector('[data-fields~="ext.gameplayRules"]')!;
  const details = holder.querySelector('details')!;
  if (!details.open) {
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
  }
  return holder.querySelector('[data-field="ext.gameplayRules"]')!;
}

/** Choose a script effect in "Add an effect" (a searchable choice) and add it. */
export async function addEffect(controls: Element, words: string): Promise<void> {
  const { act } = await import('react');
  const { buttonByText, click, typeInto } = await import('./renderer');
  const add = buttonByText(controls, 'Add effect')!;
  const input = add.closest('.fc-field-and-button')!.querySelector('input')!;
  await typeInto(input, words);
  await act(async () => {
    add.closest('.fc-field-and-button')!.querySelector('[role="option"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await click(add);
}
