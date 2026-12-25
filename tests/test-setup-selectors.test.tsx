// @vitest-environment jsdom
/**
 * The test setup's case-sensitive `data-field` selectors (tests/support/setup.ts). jsdom matched
 * `[data-field="cost"]` to a box keyed `Cost` in the descendant form and in `[data-fields~=…]`, so tests and the app's
 * own "Go to" lookup could pass on keys no editor gives. A browser matches them as written; so do tests now.
 */
import { it, expect } from 'vitest';

it('data-field and data-fields selectors match keys exactly', () => {
  document.body.innerHTML = '<div class="editor"><div data-field="Cost"><input></div><div data-fields="A Cost"></div></div>';
  expect(document.querySelector('.editor [data-field="cost"]')).toBeNull();
  expect(document.querySelector('.editor [data-field="Cost"]')).not.toBeNull();
  expect(document.querySelector('[data-fields~="cost"]')).toBeNull();
  expect(document.querySelector('[data-fields~="Cost"]')).not.toBeNull();
  const input = document.querySelector('input')!;
  expect(input.closest('[data-field="cost"]')).toBeNull();
  expect(input.closest('[data-field="Cost"]')).not.toBeNull();
  expect(input.parentElement!.matches('[data-field="cost"]')).toBe(false);
  expect(document.body.querySelectorAll('.editor [data-field="cost"]').length).toBe(0);
});
