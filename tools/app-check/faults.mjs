/* global document, NodeFilter, requestAnimationFrame, getComputedStyle -- of the page these run in. */
/**
 * What is wrong with the page as it stands, one line for each fault. Runs in the page: it uses nothing from outside.
 * `folds`: opens what is folded in the pages and shows every row of long lists, first.
 */
export async function pageFaults() {
  const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  await frame();
  const faults = new Set();
  const seen = (e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('.rj-visually-hidden, .rj-skip');
  const words = (e) => (e.textContent.trim() || e.value || e.placeholder || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 50);
  const place = (e) => {
    const field = e.closest('[data-field]')?.dataset.field;
    const named = e.closest('[class]');
    return `${named ? `${named.tagName.toLowerCase()}.${[...named.classList].join('.')}` : e.tagName.toLowerCase()}${field ? ` in “${field}”` : ''}`;
  };

  const shown = [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.textContent.trim() && seen(e));
  if (shown.length < 5) faults.add('empty: the window shows next to nothing');
  const main = document.querySelector('#main');
  if (main && !main.innerText.trim()) faults.add('empty: the page beside the list shows nothing');

  /** Whether a name of code (UNIT_WARRIOR, SQL/Units.sql, YieldChanges) is wider than a whole line of its place: it has to break somewhere. */
  const tooLongCode = (text, at) => {
    const from = text.data.slice(0, at).search(/\S+$/);
    const start = from < 0 ? at : from;
    const name = /^\S+/.exec(text.data.slice(start))[0];
    if (!/[_/\\]|[a-z\d][A-Z]|[A-Z\d]{9}/.test(name)) return false;
    let block = text.parentElement;
    while (getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
    const { paddingLeft, paddingRight } = getComputedStyle(block);
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, start + name.length);
    return [...range.getClientRects()].reduce((sum, r) => sum + r.width, 0) > block.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
  };

  // A word on two lines, though nothing in it says it may break. (Where a name of code may break, <wbr> parts it into
  // texts of their own.)
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    const e = text.parentElement;
    if (!/[\p{L}\p{N}]{2}/u.test(text.data) || e.closest('script, style, textarea, option') || !seen(e)) continue;
    for (const { 0: word, index } of text.data.matchAll(/[\p{L}\p{N}_’]{2,}/gu)) {
      const range = document.createRange();
      range.setStart(text, index);
      range.setEnd(text, index + word.length);
      const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      if (lines.size > 1 && !tooLongCode(text, index)) faults.add(`broken word: “${word}” is on ${lines.size} lines, ${place(e)}`);
    }
  }

  // Something wider than the part of the window it is in, which then scrolls sideways or cuts it off.
  for (const pane of document.querySelectorAll('.fc-topbar, #side, #main, #preview, dialog[open], .fc-app:not(:has(#main))')) {
    if (!seen(pane)) continue;
    // Where its room ends: before its scroll bar.
    const start = pane.getBoundingClientRect().left + pane.clientLeft;
    const edge = start + pane.clientWidth;
    if (pane.scrollWidth > pane.clientWidth + 1) faults.add(`too wide: ${place(pane)} is ${pane.scrollWidth - pane.clientWidth}px wider than its place`);
    for (const e of pane.querySelectorAll('*')) {
      const box = e.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || !seen(e)) continue;
      // Past the left edge nothing scrolls to it. A list's number is no element of its own: its room is what is before the entry.
      const style = getComputedStyle(e);
      let before = 0;
      if (style.display === 'list-item' && style.listStyleType === 'decimal' && style.listStylePosition === 'outside') {
        const pen = document.createElement('canvas').getContext('2d');
        pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        before = pen.measureText(`${[...e.parentElement.children].indexOf(e) + (e.parentElement.start || 1)}. `).width;
      }
      if (pane.scrollLeft === 0 && box.right > start && box.left - before < start - 1) faults.add(`cut at the left: ${before ? 'the number of ' : ''}“${words(e)}” begins ${Math.round(start - box.left + before)}px outside, ${place(e)}`);
      if (box.right <= edge + 1) continue;
      // A part that scrolls sideways on purpose (a wide table) holds what is wider than itself.
      let scrolls = false;
      for (let p = e.parentElement; p && p !== pane; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.getBoundingClientRect().right <= edge + 1) scrolls = true;
      if (!scrolls) faults.add(`too wide: “${words(e)}” ends ${Math.round(box.right - edge)}px outside, ${place(e)}`);
    }
  }
  return [...faults];
}

/** Opens every fold and "More" of a part of the page, those inside them too. Gives how many it opened. */
export async function openFolds(part) {
  let opened = 0;
  for (let round = 0; round < 6; round++) {
    const folds = [...document.querySelectorAll(`${part} details:not([open])`)].filter((d) => d.checkVisibility());
    const buttons = [...document.querySelectorAll(`${part} :is(.rj-more-btn, .fc-pack-head)[aria-expanded="false"]`)].filter((b) => b.checkVisibility() && !b.dataset.checked);
    if (folds.length + buttons.length === 0) break;
    for (const d of folds) d.open = true;
    for (const b of buttons) {
      b.dataset.checked = '1';
      b.click();
    }
    opened += folds.length + buttons.length;
    await new Promise((done) => setTimeout(done, 60));
  }
  return opened;
}
