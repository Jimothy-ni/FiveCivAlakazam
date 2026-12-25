/**
 * What jsdom lacks for the tips: popovers (showPopover, hidePopover, `:popover-open`, their two toggle events) and
 * `:focus-visible` (here: any focus). Loads the tips' own script (public/house/house-tips.js) once per test file, as
 * the page does, so a test drives what the app ships. Places are not tested here: jsdom lays nothing out.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';

const shown = new WeakSet<Element>();

function toggle(el: HTMLElement, type: 'beforetoggle' | 'toggle', newState: 'open' | 'closed'): void {
  const e = new Event(type, { bubbles: false });
  Object.assign(e, { newState, oldState: newState === 'open' ? 'closed' : 'open' });
  el.dispatchEvent(e);
}

export function installTips(): void {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  if (proto.showPopover) return;
  proto.showPopover = function (this: HTMLElement) {
    toggle(this, 'beforetoggle', 'open');
    shown.add(this);
    toggle(this, 'toggle', 'open');
  };
  proto.hidePopover = function (this: HTMLElement) {
    toggle(this, 'beforetoggle', 'closed');
    shown.delete(this);
    toggle(this, 'toggle', 'closed');
  };
  for (const p of [Element.prototype, Document.prototype] as unknown as Record<string, (s: string) => unknown>[]) {
    const { matches, querySelectorAll, querySelector } = p;
    const plain = (s: string) => s.replace(/:popover-open/g, '[popover]').replace(/:focus-visible/g, ':focus');
    const open = (s: string) => s.includes(':popover-open');
    if (matches) p.matches = function (this: Element, s: string) { return !!matches.call(this, plain(s)) && (!open(s) || shown.has(this)); };
    p.querySelectorAll = function (this: Element, s: string) {
      const all = querySelectorAll!.call(this, plain(s)) as NodeListOf<Element>;
      return open(s) ? [...all].filter((e) => shown.has(e)) : all;
    };
    p.querySelector = function (this: Element, s: string) { return open(s) ? ((p.querySelectorAll!.call(this, s) as Element[])[0] ?? null) : querySelector!.call(this, plain(s)); };
  }
  window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  window.eval(readFileSync(join(process.cwd(), 'src/renderer/public/house/house-tips.js'), 'utf8'));
}

/** The open tips, the outermost first, each by its heading, "*" when it is kept open. */
export const openTips = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('.rj-tip:popover-open')].map((t) => (t.querySelector('strong')?.textContent ?? '') + (t.hasAttribute('data-rj-pinned') ? '*' : ''));

export const openTip = (): HTMLElement => [...document.querySelectorAll<HTMLElement>('.rj-tip:popover-open')].at(-1)!;

/** The marked words of `el`, tips that are open left out. */
export const markedWords = (el: Element): string[] => [...el.querySelectorAll<HTMLElement>('.rj-help')].filter((h) => !h.closest('.rj-tip')).map((h) => h.textContent ?? '');

export const press = (key: string): Promise<void> => act(async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });

/** What the "More" of a hint says, its words read by opening it as a person does; '' where there is none. */
export async function moreOf(field: Element): Promise<string> {
  installTips();
  const more = [...field.querySelectorAll<HTMLElement>('.rj-help')].find((h) => h.textContent === 'More');
  if (!more) return '';
  await act(async () => { more.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); more.click(); });
  const words = more.nextElementSibling?.querySelector('.fc-tip-words')?.textContent ?? '';
  await act(async () => more.click());
  return words;
}
