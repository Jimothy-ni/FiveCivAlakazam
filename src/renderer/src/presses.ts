/**
 * Which press an edit came from, for the undo history (history.ts): the reducer is told what changed, not why. Read from
 * the browser's own event when an edit is sent (state.tsx), so no editor has to say it. Also how typing falls into steps,
 * and the browser's own undo for the boxes whose words are not the project's.
 */

import { shortened } from '../../core/format';

/** Which control on the page: the box it belongs to (`data-field`), its own name there, and its place among that box's controls. */
export interface Control {
  field: string;
  name: string;
  /** Its element: a word in a box's name can have the same name as the box. */
  tag: string;
  nth: number;
}

/** Where an edit came from. Everything sent while one event is handled, or in one go after a wait, has the same `turn`. */
export interface Press {
  turn: number;
  /** One run of typing (or of moving a colour or a slider): what is one step of it. */
  run?: number;
  /** One stay of the focus in a box, over all its runs. `left`: the box is being left. */
  stay?: number;
  left?: boolean;
  /** Where the caret stood when that run began, and stands now. */
  caret?: { from: number; to: number };
  /** The name of the control pressed or typed in, with the list or text it is in, and where it is. */
  what?: string;
  control?: Control;
  /** It came after a wait (a picture being added), whatever is open by now. */
  late?: boolean;
  /** An Undo offered beside the thing itself. */
  undoes?: boolean;
}

/** Typing on after a longer pause than this is another step. */
export const PAUSE_MS = 1000;
/** After this many letters the next word begins another step, so one press never takes a paragraph. */
const RUN_LETTERS = 30;

let turn = 0;
let going = false;
let runs = 0;
/** Counts each time the focus arrives somewhere. */
let stay = 0;
/** The typing of this stay: its run, and for the browser's undo what the box held when that began and what the last key left. */
interface Typing { stay: number; run: number; kind: string; letters: number; at: number; caret: { from: number; to: number } | undefined; first: string; last: string; native: boolean; sent: boolean }
let typing: Typing | null = null;
/** Where the caret stood before the key now being handled, and whether it had been moved there or some text was selected. */
let caretBefore: number | undefined;
let caretMoved = false;

const TYPED = new Set(['text', 'search', 'number', 'email', 'url', 'tel', 'password']);
export const isTextBox = (el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TYPED.has(el.type));
const isMoved = (el: EventTarget | null) => el instanceof HTMLInputElement && (el.type === 'color' || el.type === 'range');
/** The caret of a box; a number box tells none. */
const caretOf = (el: HTMLInputElement | HTMLTextAreaElement, end: 'selectionStart' | 'selectionEnd') => el[end] ?? undefined;

const tidy = (words: string | null | undefined) => words?.replace(/\s*\((optional|required)\)/g, '').replace(/\s+/g, ' ').replace(/[…:]+\s*$/, '').trim() ?? '';
const byIds = (ids: string | null) => ids?.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
const CONTROLS = 'input, select, textarea, button, summary, a';

/** A control's own name, whole. */
const ownName = (control: Element): string => tidy(control.getAttribute('aria-label') ?? byIds(control.getAttribute('aria-labelledby'))
  ?? (control as HTMLInputElement).labels?.[0]?.textContent ?? control.textContent);
/** The name of a box, a list or one text of several. */
const groupName = (group: Element | null): string => group === null ? '' : tidy(group.getAttribute('aria-label') ?? byIds(group.getAttribute('aria-labelledby'))
  ?? group.querySelector(group instanceof HTMLFieldSetElement ? 'legend' : '.rj-name')?.textContent);
const holderOf = (el: Element) => el.closest<HTMLElement>('[data-field]');

/** The control an event was on; for a choice in an open list, the box it is for. */
function controlOf(target: Element): Element | null {
  if (target.closest('[role="option"]')) return document.activeElement;
  const on = target.closest(`${CONTROLS}, label`);
  return on instanceof HTMLLabelElement ? (on.control ?? on) : on;
}

/** What a control is called, with the list or text it is one of, where its own name does not say that. */
export function controlWords(control: Element): string {
  const own = ownName(control);
  const holder = holderOf(control);
  const GROUPS = '.rj-field, fieldset';
  const near = holder?.matches('.rj-field, section, fieldset') ? holder : control.closest(GROUPS);
  // A box of its own in a list ("Offence" of a leader's goals, `Leader_Flavors.FLAVOR_OFFENSE`) has only its own name there: the list is
  // the next one out, or the fold that holds it.
  const inList = /^[A-Z]\w+\./.test(holder?.dataset.field ?? '');
  const outer = near?.parentElement?.closest(inList ? `${GROUPS}, details` : GROUPS);
  const summary = outer?.matches('details') && outer.querySelector(':scope > summary');
  const outerName = summary ? tidy((summary.querySelector('.rj-disclosure-title') ?? summary.firstChild)?.textContent) : groupName(outer ?? null);
  const group = groupName(near) === own && outerName ? outerName : groupName(near);
  // A card of a choice: the choice.
  if (control instanceof HTMLInputElement && control.type === 'radio' && group) return shortened(group, 60);
  const says = (a: string, b: string) => a.toLowerCase().includes(b.toLowerCase());
  if (!own || !group || says(own, group) || says(group, own)) return shortened(own || group, 60);
  return `${shortened(own, 60)}, ${shortened(group, 40)}`;
}

/** Where a control is, to find it again when the page has been drawn anew. */
function placeOnPage(control: Element): Control | undefined {
  const holder = holderOf(control);
  return holder ? { field: holder.dataset.field!, name: ownName(control), tag: control.tagName, nth: [...holder.querySelectorAll(CONTROLS)].indexOf(control) } : undefined;
}

/** That control among those now in the box's elements: by its name, else (`near`) the one in its place. */
export function findControl(holders: readonly HTMLElement[], { name, tag, nth }: Control, near: boolean): HTMLElement | undefined {
  const all = holders.flatMap((h) => (h.matches(CONTROLS) ? [h] : [...h.querySelectorAll<HTMLElement>(CONTROLS)]));
  return all.find((c) => c.tagName === tag && ownName(c) === name) ?? (near ? all[Math.min(Math.max(nth, 0), all.length - 1)] : undefined);
}

/** The press being handled now. */
export function pressNow(): Press {
  if (!going) {
    going = true;
    turn++;
    queueMicrotask(() => { going = false; });
  }
  const press: Press = { turn };
  // The event being handled, whichever handler this is in; nothing after a wait.
  const event = typeof window === 'undefined' ? undefined : window.event;
  if (!(event?.target instanceof Element)) return { ...press, late: true };
  const { target } = event;
  const control = controlOf(target);
  const what = control ? controlWords(control) : shortened(groupName(target.closest('.rj-field')), 60);
  const place = control ? placeOnPage(control) : undefined;
  const typed = isTextBox(target) || isMoved(target);
  if (typed && (event.type === 'input' || event.type === 'focusout') && typing?.stay === stay) {
    if (event.type === 'input') typing.sent = true;
    else press.left = true;
    press.run = typing.run;
    press.stay = stay;
    if (typing.caret) press.caret = { ...typing.caret };
  }
  return { ...press, ...(what ? { what } : {}), ...(place ? { control: place } : {}), ...(/^Undo\b/.test(what) ? { undoes: true } : {}) };
}

/** Watch the focus and the typing of the window. Returns how to stop. */
export function watchTyping(): () => void {
  const onFocus = () => {
    stay++;
    typing = null;
    caretBefore = undefined;
  };
  const begun = (value: string): Typing =>
    ({ stay, run: 0, kind: '', letters: 0, at: 0, caret: undefined, first: value, last: value, native: false, sent: false });
  const onBefore = (e: Event) => {
    if (!isTextBox(e.target)) return;
    caretBefore = caretOf(e.target, 'selectionEnd');
    const from = caretOf(e.target, 'selectionStart');
    caretMoved = from !== caretBefore || (typing?.stay === stay && typing.caret !== undefined && typing.caret.to !== from);
    // Set by the app since the last key: what the browser can take back begins again from there.
    if (typing?.stay !== stay || typing.last !== e.target.value) typing = { ...(typing?.stay === stay ? typing : begun(e.target.value)), first: e.target.value, last: e.target.value, native: false, sent: false };
  };
  const onInput = (e: Event) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || !(isTextBox(el) || isMoved(el))) return;
    const now = typing?.stay === stay ? typing : begun('');
    typing = now;
    const { inputType = '', data = null, isComposing = false } = e instanceof InputEvent ? e : {};
    // The arrows of a number box, a colour, a slider: no key was typed.
    const kind = inputType === '' ? 'moved' : /^insertFrom|^deleteBy|Replacement|^history/.test(inputType) ? 'at once' : inputType.startsWith('delete') && !isComposing ? 'delete' : 'insert';
    const at = performance.now();
    const line = /^insert(LineBreak|Paragraph)$/.test(inputType) || data === '\n';
    const caret = caretOf(el, 'selectionStart');
    const word = now.letters >= RUN_LETTERS && !!data && /\S/.test(data) && caret !== undefined && /\s/.test(el.value.charAt(caret - data.length - 1));
    if (now.run === 0 || (!isComposing && (kind !== now.kind || kind === 'at once' || line || word || caretMoved || at - now.at > PAUSE_MS)))
      Object.assign(now, { run: ++runs, kind, letters: 0, caret: caretBefore === undefined || caret === undefined ? undefined : { from: caretBefore, to: caret } });
    else if (now.caret && caret !== undefined) now.caret.to = caret;
    now.at = at;
    caretMoved = false;
    now.letters += data?.length ?? 1;
    now.sent = false;
    // What the arrows did is not in the browser's list: its undo would go to what is before that.
    if (inputType) now.last = el.value;
    now.native = inputType.startsWith('history');
  };
  window.addEventListener('focusin', onFocus, true);
  window.addEventListener('beforeinput', onBefore, true);
  window.addEventListener('input', onInput, true);
  return () => {
    window.removeEventListener('focusin', onFocus, true);
    window.removeEventListener('beforeinput', onBefore, true);
    window.removeEventListener('input', onInput, true);
  };
}

/** What is typed next begins anew: the box holds what an Undo or Redo gave it. */
export function endTyping(): void {
  typing = null;
}

/** The box in focus while it holds something typed that the project does not have yet, and leaving it would save or refuse (`data-draft`). */
export function draftBox(): HTMLElement | undefined {
  const box = document.activeElement;
  return box instanceof HTMLElement && box.matches('[data-draft]') ? box : undefined;
}

/**
 * The browser's own undo or redo, only in a box whose words are not the project's (a search, a dialog, a name typed for a
 * button), and only of what was typed there since the focus came to it. Its list is the window's, not the box's: unasked it
 * takes back typing in another box, and it says it can undo a value the app has set since, which does nothing. In the
 * project's own boxes the history does it (history.ts): two lists of the same typing would lose each other's Redo.
 */
export function undoInOwnBox(back: boolean): boolean {
  const box = document.activeElement;
  if (!isTextBox(box) || typing?.stay !== stay || typing.last !== box.value || !(back ? box.value !== typing.first : typing.native)) return false;
  const own = box.type === 'search' || !!box.closest('dialog') || box.getAttribute('aria-expanded') === 'true' || (!typing.sent && !draftBox());
  const command = back ? 'undo' : 'redo';
  // The browser has no other way to ask for it from a script.
  if (!own || !document.queryCommandEnabled?.(command)) return false;
  const was = box.value;
  document.execCommand(command);
  return box.value !== was;
}
