/**
 * Marked words and their tips: a word of the glossary (core/glossary.ts) in a hint, a note or a problem is a help
 * button with a dotted underline; hovering, focusing or pressing it opens its entry, whose own words open theirs, as
 * deep as one likes. Opening, keeping open, and Escape are public/house/house-tips.js; this file draws
 * the markup it needs, fills a tip only while it is open, and keeps it in the window and off the box it is about
 * (`fc-tip` in terms.css).
 *
 * A word in a box's name is marked too (NameWords).
 *
 * Keys: a word under a box is no stop for Tab, so filling in a form takes no more presses than before; F1 in a box goes
 * to its first word, those of its name before those of its hint, F1 again to the next and at last back to the box. In a text outside a box the first word is a stop
 * and F1 goes to its next ones; the summary beside an editor is one text (AsOneText). Tab never goes into a tip; Enter does (tipKeys.ts).
 */

import { Children, cloneElement, createContext, Fragment, isValidElement, memo, useContext, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode, type RefObject } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { withMinus } from '../../core/format';
import { GLOSSARY_BY_ID } from '../../core/glossary';
import { markTerms, MOST_MARKS } from '../../core/glossaryMarks';
import { tipOpened } from './tipKeep';
import { enterTip, keyboardUsed, tipStops } from './tipKeys';
import { placeTip, wordOf } from './tipPlace';
import { hintParts } from '../../core/hintParts';
import './terms.css';

/** The entries of the tips around a text: not marked again inside themselves. */
const Around = createContext<readonly string[]>([]);
/** The field whose name the words are in: their tips stand at its end, since in the name their text would be part of it. */
const InName = createContext<RefObject<HTMLElement | null> | null>(null);
/** Whether the words here are reached from their box with F1 rather than by Tab. */
export const UnderBox = createContext(false);

/**
 * A word (or "More") with a tip after it. Until someone points at it, focuses it or presses it, only the word is on
 * the page: a page has hundreds. The tip is put there in the same event, before house-tips.js looks for it, and
 * its words only while it is open. `text` names the text the word stands in, and `next` says it is not its first.
 */
export function Tip({ word, label, title, text, next, children }: { word: ReactNode; label?: string | undefined; title: ReactNode; text?: string | undefined; next?: boolean | undefined; children: ReactNode }) {
  const id = useId();
  const [there, setThere] = useState(false);
  const [open, setOpen] = useState(false);
  const underBox = useContext(UnderBox);
  const inTip = useContext(Around).length > 0;
  const field = useContext(InName);
  const put = there ? undefined : () => flushSync(() => setThere(true));
  return (
    <>
      <button
        type="button"
        className="rj-help"
        popoverTarget={there ? id : undefined}
        aria-label={label}
        data-text={text}
        tabIndex={underBox || inTip || next ? -1 : undefined}
        onPointerOver={put}
        onPointerDown={put}
        onFocus={put}
        onClick={
          // Pressed without any of those, as a screen reader may: the press again, now that there is something to open.
          // A press by key goes into the tip it keeps open, once house-tips.js has done so.
          (e) => {
            const button = e.currentTarget;
            if (!put) {
              if (e.detail === 0) enterTip(document.getElementById(id));
              return;
            }
            e.preventDefault();
            put();
            // After this press is over: a button does not take a press inside its own.
            queueMicrotask(() => button.click());
          }
        }
      >
        {word}
      </button>
      {/* The two parts stay when it closes: house-tips.js adds its own last line after them. */}
      {there && placed(
        <span
          className="rj-popover rj-tip fc-tip"
          id={id}
          popover="auto"
          role="note"
          aria-labelledby={`${id}-name`}
          onBeforeToggle={(e) => {
            if (e.target !== e.currentTarget || e.newState !== 'open') return;
            // Filled before the browser places it, so it is placed by its real size.
            flushSync(() => setOpen(true));
            tipOpened(e.currentTarget);
            // Once house-tips.js has shown it, and before it is painted.
            const tip = e.currentTarget;
            queueMicrotask(() => {
              placeTip(tip);
              tipStops(tip);
            });
          }}
          onToggle={(e) => {
            if (e.target !== e.currentTarget || e.newState !== 'closed') return;
            setOpen(false);
          }}
        >
          <strong id={`${id}-name`}>{open && title}</strong>
          <span className="fc-tip-words"><InName.Provider value={null}>{open && children}</InName.Provider></span>
        </span>,
        field?.current
      )}
    </>
  );
}

const placed = (tip: ReactNode, end: HTMLElement | null | undefined) => (end ? createPortal(tip, end) : tip);

function Term({ id, words, text, next }: { id: string; words: string; text: string; next: boolean }) {
  const around = useContext(Around);
  const entry = GLOSSARY_BY_ID.get(id)!;
  return (
    <Tip word={words} title={entry.name} text={text} next={next}>
      <Around.Provider value={[...around, id]}>
        <Words text={entry.text} />
      </Around.Provider>
    </Tip>
  );
}

/** Lines that are read as one text (the summary beside an editor): one stop for Tab at the first marked word, and F1 through them all. */
const OneText = createContext<{ name: string; first: string | undefined } | null>(null);
export function AsOneText({ lines, children }: { lines: readonly string[]; children: ReactNode }) {
  const name = useId();
  const first = lines.find((l) => markTerms(l).some((m) => m.id));
  const value = useMemo(() => ({ name, first }), [name, first]);
  return <OneText.Provider value={value}>{children}</OneText.Provider>;
}

/** One text with its words marked; `skip` names entries not to mark, joined by spaces. */
export const Words = memo(function Words({ text, skip }: { text: string; skip?: string | undefined }) {
  const around = useContext(Around);
  const own = useId();
  const one = useContext(OneText);
  return <>{drawn(text, skip ? [...around, ...skip.split(' ')] : around, new Set(), around.length > 0, one?.name ?? own, !!one && one.first !== text)}</>;
});

/** For a list of lines: what each is to skip, so that a word is marked only in the first line that has it. */
export function markedBefore(lines: readonly string[]): ReadonlyMap<string, string> {
  const seen: string[] = [];
  const out = new Map<string, string>();
  for (const line of lines) {
    if (out.has(line)) continue;
    out.set(line, seen.join(' '));
    for (const m of markTerms(line, { skip: seen })) if (m.id) seen.push(m.id);
  }
  return out;
}

/** A tip's text that is not an entry of the glossary (the rest of a hint): every word in it may be marked. */
export function TipWords({ text }: { text: string }) {
  const around = useContext(Around);
  return (
    <Around.Provider value={around.length ? around : IN_TIP}>
      <Words text={text} />
    </Around.Provider>
  );
}
const IN_TIP: readonly string[] = [''];

function drawn(text: string, around: readonly string[], seen: Set<string>, inTip: boolean, name: string, later = false): ReactNode[] {
  return withTouching(markTerms(withMinus(text), { skip: [...around, ...seen], inTip, most: Math.max(0, MOST_MARKS - seen.size) }), (m, i) => {
    const next = later || seen.size > 0;
    seen.add(m.id);
    return <Term key={`${i}:${m.id}`} id={m.id} words={m.text} text={name} next={next} />;
  });
}

/** The pieces of a text, the marked ones drawn by `term`, each with what touches it. */
function withTouching(parts: readonly { text: string; id?: string | undefined }[], term: (m: { text: string; id: string }, i: number) => ReactNode): ReactNode[] {
  // What touches a marked word goes with it to the next line: a line may break beside a button, before a full stop or "’s".
  const before = (i: number) => (parts[i]?.id ? (/\S*$/.exec(parts[i - 1]?.id ? '' : (parts[i - 1]?.text ?? ''))![0]) : '');
  const after = (i: number) => (parts[i]?.id ? (/^\S*/.exec(parts[i + 1]?.id ? '' : (parts[i + 1]?.text ?? ''))![0]) : '');
  return parts.map((m, i) => {
    if (!m.id) {
      const from = after(i - 1).length;
      const to = m.text.length - before(i + 1).length;
      // A piece between two marked words with no space in it (a slash) stays with the first.
      return to > from ? m.text.slice(from, to) : '';
    }
    const word = term({ text: m.text, id: m.id }, i);
    const head = after(i - 2).length >= (parts[i - 1]?.text.length ?? 1) && parts[i - 2]?.id ? '' : before(i);
    const tail = after(i);
    return head || tail ? <span key={`${i}:${m.id}`} className="fc-with-word">{head}{word}{tail}</span> : word;
  });
}

/* The words in the names of boxes. Each entry is marked in one name on the page, the first that has it, and not in a name
   whose own hint marks it: with every name marked, the page would be all dots. */

/** Around boxes whose names are left plain: the game rules and the lists of computer players say each word in their lines. */
export const PlainNames = createContext(false);
/** The boxes on the page whose names have an entry, the first one first: that one marks it. */
const named = new Map<string, symbol[]>();
const nameListeners = new Set<() => void>();
let toTell = false;
/** Once for all the boxes that come or go together, and before they are painted. */
function namesChanged(): void {
  if (toTell) return;
  toTell = true;
  queueMicrotask(() => {
    toTell = false;
    for (const l of nameListeners) l();
  });
}
const onNames = (l: () => void) => {
  nameListeners.add(l);
  return () => void nameListeners.delete(l);
};
const markedIn = (text: string) => markTerms(text, { most: Infinity }).flatMap((m) => (m.id ? [m.id] : []));

/**
 * A box's name with its game words marked. Pointing at one, or F1 in the box, opens its tip; a press goes to the box, as
 * on the rest of the name (see the click listener below).
 */
export function NameWords({ text, hint, field }: { text: string; hint: string | undefined; field: RefObject<HTMLElement | null> }) {
  const plain = useContext(PlainNames);
  const me = useRef(Symbol(text)).current;
  const has = useMemo(() => {
    if (plain) return '';
    const said = new Set(hint ? markTerms(hintParts(hint).stays).map((m) => m.id) : []);
    return markedIn(text).filter((id) => !said.has(id)).join(' ');
  }, [text, hint, plain]);
  useLayoutEffect(() => {
    if (!has) return;
    const ids = has.split(' ');
    for (const id of ids) (named.get(id) ?? named.set(id, []).get(id)!).push(me);
    namesChanged();
    return () => {
      for (const id of ids) named.set(id, named.get(id)!.filter((n) => n !== me));
      namesChanged();
    };
  }, [has, me]);
  const mine = useSyncExternalStore(onNames, () => has && has.split(' ').filter((id) => named.get(id)?.[0] === me).join(' '));
  if (!mine) return <>{withMinus(text)}</>;
  const ids = mine.split(' ');
  return (
    <UnderBox.Provider value={true}>
      <InName.Provider value={field}>
        {withTouching(markTerms(withMinus(text), { most: Infinity }).map((m) => (m.id && !ids.includes(m.id) ? { text: m.text } : m)), (m, i) => <Term key={i} id={m.id} words={m.text} text={text} next={false} />)}
      </InName.Provider>
    </UnderBox.Provider>
  );
}

// A press on a word in a box's name is a press on the name: a button in it would take it. On the window, in the capture
// phase, before house-tips.js. One without a pointer (a screen reader's, Enter after F1) opens the tip.
if (typeof window !== 'undefined') {
  window.addEventListener('click', (e) => {
    const word = e.target instanceof Element ? e.target.closest('label.rj-name .rj-help') : null;
    const label = word?.closest('label');
    if (!label || e.detail === 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    label.control?.focus();
    label.click();
  }, true);
}

/** Elements that only hold words of the note. */
const WORDY = new Set<unknown>(['strong', 'em', 'b', 'i', 'span', 'p', 'div', 'ul', 'li', Fragment]);

/**
 * The words of a note with its glossary words marked, each once: only the text of the note itself and of its plain
 * parts. A button, a link, code or another component keeps its words as they are.
 */
export function Terms({ children }: { children: ReactNode }) {
  const around = useContext(Around);
  const seen = new Set<string>();
  const name = useId();
  const walk = (node: ReactNode): ReactNode =>
    Children.map(node, (child) => {
      if (typeof child === 'string') return <>{drawn(child, around, seen, around.length > 0, name)}</>;
      if (isValidElement(child) && WORDY.has(child.type)) {
        const el = child as ReactElement<{ children?: ReactNode }>;
        return el.props.children === undefined ? el : cloneElement(el, undefined, walk(el.props.children));
      }
      return child;
    });
  return <>{walk(joined(children))}</>;
}

/** Neighbouring pieces of text as one, so `3 {plural} of ranged attack` is read as the sentence it is. */
function joined(node: ReactNode): ReactNode {
  const out: ReactNode[] = [];
  for (const child of Children.toArray(node)) {
    const piece = typeof child === 'number' ? String(child) : child;
    const last = out.length - 1;
    if (typeof piece === 'string' && typeof out[last] === 'string') out[last] = (out[last] as string) + piece;
    else out.push(piece);
  }
  return out;
}

const LINE_SEEN = 'fivecam.tipsLineSeen';
const lineSeen = () => {
  try {
    return window.localStorage?.getItem(LINE_SEEN) === '1';
  } catch {
    return false;
  }
};

/** For a newcomer, on the start page and at the top of an editor until "Got it": what the dotted words are, with one to try. */
export function TipsLine() {
  const [seen, setSeen] = useState(lineSeen);
  if (seen) return null;
  return (
    <p className="rj-note fc-tips-line">
      <Words text={TIPS_LINE} />{' '}
      <button
        type="button"
        className="rj-text-btn"
        onClick={() => {
          try {
            window.localStorage?.setItem(LINE_SEEN, '1');
          } catch {
            // Not remembered this time; it still goes now.
          }
          setSeen(true);
          (document.getElementById('editor-heading') ?? document.getElementById('welcome-title'))?.focus();
        }}
      >
        Got it
      </button>
    </p>
  );
}
const TIPS_LINE = 'Words with a dotted line, such as promotion, are explained when you point at them.';

/** The box a help word belongs to: the field around it, and the words of that field's own hint. */
const helpOf = (field: Element) => [...field.querySelectorAll<HTMLElement>('.rj-help')].filter((h) => h.closest('.rj-field') === field && !h.closest('.rj-tip'));
const BOXES = 'input, select, textarea, button:not(.rj-help, .rj-tip-pin)';

/** The box each trip to the words began in, so the last F1 goes back to that one of a field with several. */
let from: HTMLElement | null = null;

/** F1 in a box: to its hint's first word, then the next, then back; on a word of a text without a box, to its next word. Whether there was anywhere to go. */
function helpKey(active: Element | null): boolean {
  const word = active?.closest('.rj-help, .rj-tip');
  // From a tip or a word: the outermost word it hangs from.
  let start: Element | null = active;
  if (word) for (let t = active!.closest('.rj-tip'); t; t = t.parentElement?.closest('.rj-tip') ?? null) start = wordOf(t);
  let field = start?.closest('.rj-field') ?? null;
  while (field && helpOf(field).length === 0) field = field.parentElement?.closest('.rj-field') ?? null;
  if (!field) {
    // A text on its own: round its words.
    const word = start instanceof HTMLElement && start.matches('.rj-help') ? start : null;
    if (!word) return false;
    const all = [...document.querySelectorAll<HTMLElement>('.rj-help[data-text]')].filter((h) => h.dataset.text === word.dataset.text);
    keyboardUsed();
    all[(all.indexOf(word) + 1) % all.length]?.focus();
    return true;
  }
  const words = helpOf(field);
  const at = start ? words.indexOf(start as HTMLElement) : -1;
  if (at < 0) from = active as HTMLElement;
  const back = from?.isConnected && field.contains(from) ? from : field.querySelector<HTMLElement>(BOXES);
  keyboardUsed();
  (at + 1 < words.length ? words[at + 1]! : back)?.focus();
  return true;
}

/** F1 for the whole window. */
export function useHelpKey(): void {
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && helpKey(document.activeElement)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
