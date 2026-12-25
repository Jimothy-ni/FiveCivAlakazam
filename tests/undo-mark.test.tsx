// @vitest-environment jsdom
/** The mark on the box an Undo changed: two changes of one box taken back soon after each other, each marked for its whole time. */
import { afterEach, expect, it, vi } from 'vitest';
import { showControl } from '../src/renderer/src/editors/shared/widgets';

afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

it('the mark of the change before does not end the mark of this one', () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<main id="main"><div class="editor"><div class="rj-field" data-field="Combat"><input type="number"></div></div></main>';
  const marked = () => document.querySelector('.fc-shown') !== null;
  showControl({ field: 'Combat' }, () => false);
  vi.advanceTimersByTime(1000);
  expect(marked()).toBe(true);
  showControl({ field: 'Combat' }, () => false);
  vi.advanceTimersByTime(1000);
  expect(marked()).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(marked()).toBe(false);
});
