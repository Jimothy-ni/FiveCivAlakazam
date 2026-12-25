/** Small shared form controls, all controlled components. */

import React, { createContext, Fragment, memo, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ArtAsset, RGBColor } from '../../core/types';
import { DB_OTHER_NAMES } from '../../core/schema/civ5db.generated';
import { useAppState } from './state';
import { foldText } from '../../core/vendor/modules/text-fold';
import { plainSigns, withMinus } from '../../core/format';
import { typedText } from '../../core/gameText';
import { WORDS } from '../../core/vocabulary';
import { failureWords } from '../../core/failureWords';
import { hintParts } from '../../core/hintParts';
import { listOpened } from './tipKeep';
import { listPlace, roomOf } from './pickerPlace';
import { markedBefore, NameWords, Tip, TipWords, UnderBox, Words } from './terms';
import { flushSync } from 'react-dom';
import { useChosenInView } from './chosenInView';
import { trackFile } from './exportsInFlight';
import { useSayIfGone } from './sayIfGone';
import { usePictureDrop, type Over } from './pictureDrop';
import { gameNamesIn, useShowGameNames, withoutGameNames } from './gameNames';

/**
 * Opens a `<dialog>` as a modal while it is on the page. It unmounts before the browser can return focus, so that is
 * done here: to the button that opened it, while that button is still on the page (after a delete it is gone, and the
 * caller moves focus instead). The opener is read during the first render, before an autoFocus moves focus into the dialog.
 */
export function useModalDialog(ref: React.RefObject<HTMLDialogElement | null>) {
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // showModal is missing in some test DOMs; the open attribute still shows it there.
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [opener, ref]);
}

/**
 * Confirmation dialog: a native modal `<dialog>` asking before a
 * delete. Cancel is focused first, so Enter or a double-click never deletes;
 * Escape and Cancel close it without acting, and a click outside does nothing.
 * Kept inside the React tree rather than the native `window.confirm`, which in
 * Electron steals input focus from the renderer when it closes.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: {
  /** The question, naming the thing: "Delete the unit Wave Rider?" */
  title: string;
  /** Exactly what will be lost. */
  message: string;
  /** The verb and noun of the question: "Delete unit". */
  confirmLabel: string;
  /** What not doing it means, where "Cancel" does not say it. */
  cancelLabel?: string | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Ids of its own, so two dialogs (or a page with several) never share one.
  const idBase = useId();
  const titleId = `${idBase}-title`;
  const messageId = `${idBase}-message`;
  useModalDialog(ref);
  return (
    <dialog
      ref={ref}
      className="rj-dialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={messageId}>{message}</p>
      <div className="rj-actions">
        <button type="button" className="rj-btn rj-quiet" autoFocus onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" className="rj-btn rj-danger" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

/** A text at its arrows. */
export const sidesOfArrows = (text: string): string[] => text.split(/ [→›] /);

/**
 * Words with a drawn arrow (rj-i-to) where the text has " → ": between an old and a new value a screen reader hears
 * "now", and along a path ("Civilization → City look", "Documents › My Games") it hears "then". The text itself keeps its arrow, for the files.
 */
export function ArrowWords({ text, heard = 'now', skip }: { text: string; heard?: 'now' | 'then'; /** Marks the game's words in it, but for these entries ('' for none). */ skip?: string | undefined }) {
  const parts = sidesOfArrows(text);
  const before = skip === undefined ? undefined : markedBefore(parts);
  const words = (part: string) => (before ? <Words text={part} skip={`${skip} ${before.get(part)}`.trim()} /> : part);
  if (parts.length === 1) return <>{words(text)}</>;
  return (
    <span>
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 && <>{' '}<Arrow heard={heard} />{' '}</>}
          {words(part)}
        </React.Fragment>
      ))}
    </span>
  );
}

function Arrow({ heard }: { heard: string }) {
  return <><span className="rj-icon rj-i-to" aria-hidden="true" /><span className="rj-visually-hidden">{heard}</span></>;
}

/** A code or file name in running text, which may break after an underscore, a slash or a comma, before it would break inside a word; `capitals`: and before a capital, for a name alone on its lines. */
export function Breakable({ text, capitals }: { text: string; capitals?: boolean }) {
  return <>{text.split(capitals ? /(?<=[_/\\,])|(?<=[a-z\d])(?=[A-Z])/ : /(?<=[_/\\,])/).map((piece, i) => <Fragment key={i}>{i > 0 && <wbr />}{piece}</Fragment>)}</>;
}

/** The words of a box's hint, whose "(Modders: …)" asides break at an underscore or a capital where a name is wider than a line. */
function WithGameNames({ text }: { text: string }) {
  return <>{text.split(/(\(Modders: [^)]*\))/).map((part, i) => (i % 2 ? <Breakable key={i} text={part} capitals /> : <Words key={i} text={part} />))}</>;
}

/** Whether a word is wider than a line of the list it is in ({@link CodeList}); no list, no such word. */
const WiderThanLine = createContext<(word: string) => boolean>(() => false);

/** A sentence with code or file names in it: each goes to the next line whole; one wider than a line runs on and breaks at an underscore, a slash or a comma. */
export function WithCodeNames({ text }: { text: string }) {
  const wider = useContext(WiderThanLine);
  return <>{text.split(/(\s+)/).map((word, i) => (/[_/\\]/.test(word) ? <span key={i} className={wider(word) ? undefined : 'fc-code-name'}><Breakable text={word} /></span> : <Fragment key={i}>{word}</Fragment>))}</>;
}

/** A plain list of sentences with code names. It knows the width of its lines, in the window and text size of the moment. */
export function CodeList({ children }: { children: React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [wider, setWider] = useState<(word: string) => boolean>(() => () => false);
  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul || typeof ResizeObserver === 'undefined') return;
    let last = '';
    const measure = () => {
      // An entry, not the list: its letters are smaller.
      const entry = ul.firstElementChild;
      if (!entry) return;
      const style = getComputedStyle(entry);
      const line = entry.clientWidth;
      // Not `style.font`: it is empty where a font setting has no place in the short form, as here (font-variant-emoji).
      const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const context = document.createElement('canvas').getContext('2d');
      // Nothing to measure while its fold is closed.
      if (!(line > 0) || !context || last === `${line} ${font}`) return;
      last = `${line} ${font}`;
      context.font = font;
      setWider(() => (word: string) => context.measureText(word).width > line);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(ul);
    return () => observer.disconnect();
  }, []);
  return <ul ref={list} className="fc-plain-list"><WiderThanLine.Provider value={wider}>{children}</WiderThanLine.Provider></ul>;
}

/** The place of a file or folder. It has no spaces to break a line at, so it may break after each slash. */
export function Path({ at, className }: { at: string; className?: string }) {
  return <code className={className}>{at.split(/(?<=[^\\/][\\/])/).map((piece, i) => <Fragment key={i}>{i > 0 && <wbr />}{piece}</Fragment>)}</code>;
}

/**
 * A failure's own technical text, folded away under "Technical details" so the
 * sentence above it can say what failed in plain words.
 */
export function TechnicalDetails({ text }: { text: string }) {
  return (
    <details className="rj-disclosure fc-tech">
      <summary>Technical details</summary>
      <div className="rj-body">
        <code>{text}</code>
      </div>
    </details>
  );
}

/** Folded sections the user has opened or closed, by key, so they stay that way across tab switches and re-renders. */
const openSections = new Set<string>();
const closedSections = new Set<string>();
/** The project is closed: the next one opens with its folds as they start. */
export function forgetFolds(): void {
  openSections.clear();
  closedSections.clear();
}

/** The title of the fold around a field: a list with the same name says it only to a screen reader. */
const FoldTitle = createContext('');
/** The name of a group's first box, where it stands alone in its row: under a fold of the same name it needs no name in sight. Every other box keeps it. */
export const FirstBox = createContext('');

/**
 * A fold whose body mounts only while it is open, so a long list of
 * folded sections costs nothing until one is opened. With `rememberKey`, a
 * section the user opened (or closed) is still so when they come back to it.
 * `count` adds "N set" to the summary (how many of its boxes hold a value);
 * `defaultOpen` starts it open when the user has not chosen.
 */
export function LazyDisclosure({
  summary,
  rememberKey,
  count,
  countWords,
  defaultOpen,
  ofBox,
  children,
}: {
  summary: string;
  rememberKey?: string | undefined;
  count?: number | undefined;
  /** Its own words beside the title in place of "N set" ("3 of 12 translated"). */
  countWords?: string | undefined;
  defaultOpen?: boolean | undefined;
  /** It belongs to the box above it, so no line sets it off as a part of its own. */
  ofBox?: boolean | undefined;
  children: () => React.ReactNode;
}) {
  const [open, setOpen] = useState(() =>
    rememberKey && openSections.has(rememberKey) ? true : rememberKey && closedSections.has(rememberKey) ? false : !!defaultOpen
  );
  return (
    <details
      className={ofBox ? 'rj-disclosure fc-of-box' : 'rj-disclosure'}
      open={open}
      onToggle={(e) => {
        const now = (e.currentTarget as HTMLDetailsElement).open;
        if (rememberKey) {
          (now ? openSections : closedSections).add(rememberKey);
          (now ? closedSections : openSections).delete(rememberKey);
        }
        setOpen(now);
      }}
    >
      <summary>
        {summary}
        {countWords ? <span className="rj-count"> {countWords}</span> : count ? <span className="rj-count"> {count.toLocaleString('en-US')} set</span> : null}
      </summary>
      <div className="rj-body rj-form"><FoldTitle.Provider value={summary}>{open ? children() : null}</FoldTitle.Provider></div>
    </details>
  );
}

export interface TabSpec {
  id: string;
  label: string;
  /** Built lazily so only the visible tab's inputs mount. */
  render: () => React.ReactNode;
  /** The fields (component properties or table columns) this tab holds, so a problem can lead to it. */
  fields?: string[] | undefined;
}

/**
 * A tab row with the keyboard behaviour of a tablist: the current tab is
 * the one tab stop, Left/Right move between tabs (wrapping), Home and End go to
 * the ends, and each tab names the panel it controls. The caller renders the
 * panel with `id={panelId}` and `aria-labelledby={tabId(active)}`.
 */
export function TabList({
  label,
  tabs,
  active,
  onSelect,
  idBase,
}: {
  label: string;
  tabs: { id: string; label: string; count?: number | undefined; marker?: React.ReactNode }[];
  active: string;
  onSelect: (id: string) => void;
  idBase: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, tabs.findIndex((t) => t.id === active));
  const move = (to: number) => {
    const next = (to + tabs.length) % tabs.length;
    onSelect(tabs[next]!.id);
    refs.current[next]?.focus();
  };
  return (
    <div
      className="rj-tabs"
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(index + 1);
        else if (e.key === 'ArrowLeft') move(index - 1);
        else if (e.key === 'Home') move(0);
        else if (e.key === 'End') move(tabs.length - 1);
        else return;
        e.preventDefault();
      }}
    >
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          id={`${idBase}-tab-${t.id}`}
          type="button"
          role="tab"
          aria-selected={i === index}
          aria-controls={`${idBase}-panel`}
          tabIndex={i === index ? 0 : -1}
          className="rj-tab"
          onClick={() => onSelect(t.id)}
        >
          {t.label}
          {t.count !== undefined && <>{' '}<span className="rj-count">{t.count.toLocaleString('en-US')}</span></>}
          {t.marker}
        </button>
      ))}
    </div>
  );
}

/**
 * Sectioned editor layout: a row of tab buttons over one visible panel. Only
 * the active tab's content is mounted (inputs elsewhere are controlled by the
 * project store, so nothing is lost when switching). The active tab resets when
 * `resetKey` changes — e.g. selecting a different component.
 */
export function Tabs({
  tabs,
  resetKey,
  markers,
  rememberTab,
  goTo,
}: {
  tabs: TabSpec[];
  resetKey?: string | undefined;
  rememberTab?: ((id: string) => void) | undefined;
  /** A marker shown on a tab (a problem badge), by tab id. */
  markers?: Record<string, React.ReactNode> | undefined;
  /** A request to open a tab; a new request object opens it again. */
  goTo?: { tab: string } | null | undefined;
}) {
  const idBase = useId().replace(/:/g, '');
  // Back to focuses the selected tab on the first frame, before passive effects may run.
  const [active, setActive] = useState(goTo?.tab ?? tabs[0]?.id ?? '');
  useEffect(() => {
    setActive(tabs[0]?.id ?? '');
    // Reset to the first tab only when the subject changes, not when the tab list is rebuilt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  useEffect(() => {
    if (goTo) setActive(goTo.tab);
  }, [goTo]);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  if (current && tabs.length === 1) {
    return (
      <section className="editor-tabs" aria-labelledby={idBase}>
        {/* “Basics” alone tells nothing: it is there for a screen reader and the focus, and takes no room. What is left
            to do on it is said beside the title. */}
        <h2 className={current.label === 'Basics' ? 'fc-only-section rj-visually-hidden' : 'fc-only-section'} data-section-id={current.id} id={idBase} tabIndex={-1}>
          {current.label}{markers?.[current.id] && <>{' '}{markers[current.id]}</>}
        </h2>
        <div className="editor-tabpanel rj-form" tabIndex={-1}>{current.render()}</div>
      </section>
    );
  }
  const listed = markers ? tabs.map((t) => ({ ...t, marker: markers[t.id] })) : tabs;
  return (
    <div className="editor-tabs">
      <TabList label="Sections" tabs={listed} active={current?.id ?? ''} onSelect={(id) => { setActive(id); rememberTab?.(id); }} idBase={idBase} />
      {/* Focusable (APG tabs), so Tab from the tab row reaches the panel and its ring shows where you are. */}
      <div className="editor-tabpanel rj-form" role="tabpanel" tabIndex={0} id={`${idBase}-panel`} aria-labelledby={current ? `${idBase}-tab-${current.id}` : undefined}>
        {current?.render()}
      </div>
    </div>
  );
}

/** The errors of the open item by the key of the box each is about, in words: a Field marks its box and says it there. */
export const FieldErrors = createContext<ReadonlyMap<string, string>>(new Map());

// A picker popup needs its own accessible name when navigated separately.
const FieldNameId = createContext<string | undefined>(undefined);

/**
 * The words under a box: the line that says what it is for, with its warnings and limits; examples and finer points
 * open from "More" (core/hintParts.ts says which is which).
 */
export const Hint = memo(function Hint({ text, id, of }: { text: string; id?: string | undefined; of: string }) {
  const { stays, tip } = hintParts(text);
  return (
    <UnderBox.Provider value={true}>
      <span className="rj-note">
        <span id={id}><WithGameNames text={stays} /></span>
        {tip && (
          <>
            {' '}
            <Tip word="More" label={`More about ${of}`} title={of}>
              <TipWords text={tip} />
            </Tip>
          </>
        )}
      </span>
    </UnderBox.Provider>
  );
});

/**
 * A single control gets a linked label. Compound controls use a named group,
 * so clicking a list title never activates its first Remove button.
 */
export function Field({
  label,
  hint,
  compound,
  optional,
  fieldKey,
  children,
}: {
  label: string;
  hint?: string | undefined;
  compound?: boolean;
  /** Marks a field that may be left empty ("(optional)" stands beside its name). */
  optional?: boolean | undefined;
  /** The property or column this field edits, so a problem's "Go to" can find it. */
  fieldKey?: string | undefined;
  children: React.ReactNode;
}) {
  // The game's own names ("(Modders: Building_FreeUnits)") only with "Show game
  // names" on; otherwise they are in the name's tooltip, for a modder who hovers.
  const gameNames = useShowGameNames();
  const tip = !gameNames && hint ? gameNamesIn(hint).join(', ') || undefined : undefined;
  hint = hint && !gameNames ? withoutGameNames(hint) || undefined : hint;
  const nameId = useId();
  const noteId = `${nameId}-note`;
  const errorId = `${nameId}-error`;
  const first = useContext(FirstBox);
  const saidAbove = useContext(FoldTitle) === label && (compound || first === label);
  const fieldErrors = useContext(FieldErrors);
  const error = fieldKey === undefined ? undefined : fieldErrors.get(fieldKey);
  const fieldRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLLabelElement>(null);
  const marked = useRef<Element | null>(null);
  // Reach through custom controls, keeping their own names and descriptions.
  // Write only what changed: hundreds of fields can render on each keystroke.
  useLayoutEffect(() => {
    if (compound) return;
    const box = fieldRef.current?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea');
    const caption = labelRef.current;
    if (!box || !caption) return;
    if (!box.id) box.id = `${nameId}-box`;
    if (caption.htmlFor !== box.id) caption.htmlFor = box.id;
    if (!box.hasAttribute('aria-label') && box.getAttribute('aria-labelledby') !== nameId) box.setAttribute('aria-labelledby', nameId);
    const current = box.getAttribute('aria-describedby');
    const described = (current ?? '').split(/\s+/).filter((t) => t && t !== noteId && t !== errorId);
    if (hint) described.push(noteId);
    if (error) described.push(errorId);
    // Only the mark set here is taken away here: a number box marks itself while a refused number is typed.
    if (error) {
      box.setAttribute('aria-invalid', 'true');
      marked.current = box;
    } else if (marked.current) {
      marked.current.removeAttribute('aria-invalid');
      marked.current = null;
    }
    const next = described.join(' ');
    if (next && next !== current) box.setAttribute('aria-describedby', next);
    else if (!next && current !== null) box.removeAttribute('aria-describedby');
  });
  const name = (
    <>
      {/* A name nobody sees holds no marked word: Tab or F1 would go to a button out of sight. */}
      {saidAbove ? label : <NameWords text={label} hint={hint} field={fieldRef} />}
      {optional && <span className="rj-optional"> (optional)</span>}
    </>
  );
  return (
    <div
      ref={fieldRef}
      className="rj-field"
      role={compound ? 'group' : undefined}
      aria-labelledby={compound ? nameId : undefined}
      aria-describedby={compound ? [hint && noteId, error && errorId].filter(Boolean).join(' ') || undefined : undefined}
      data-field={fieldKey}
    >
      {compound ? (
        <span className={saidAbove ? 'rj-visually-hidden' : 'rj-name'} id={nameId} title={tip}>{name}</span>
      ) : (
        <label ref={labelRef} className={saidAbove ? 'rj-visually-hidden' : 'rj-name'} id={nameId} title={tip}>{name}</label>
      )}
      <FieldNameId.Provider value={nameId}>{children}</FieldNameId.Provider>
      {error && <span className="rj-error" id={errorId}>{gameNames ? error : withoutGameNames(error)}</span>}
      {hint && <Hint text={hint} id={noteId} of={label} />}
    </div>
  );
}

/**
 * One entry of a list whose entries have several boxes: a small framed form, its name and Remove on the first line, then
 * its boxes in the form's grid, each a Field with its name in sight; `after`: notes about the entry.
 */
export function EntryForm({ title, what, fieldKey, onRemove, children, after }: {
  title: string;
  /** What Remove takes out ("rule 1"); an entry that cannot go has none. */
  what?: string | undefined;
  fieldKey?: string | undefined;
  onRemove?: (() => void) | undefined;
  children: React.ReactNode;
  after?: React.ReactNode;
}) {
  return (
    <div className="rj-repeat-item fc-entry-form" data-field={fieldKey}>
      <div className="rj-head">
        <span className="rj-grow">{title}</span>
        {onRemove && <RemoveButton what={what ?? title} onClick={onRemove} />}
      </div>
      <div className="rj-form-grid rj-auto">{children}</div>
      {after}
    </div>
  );
}

/**
 * The one inline Remove (Remove takes out of a list, Delete destroys): takes a row out of
 * the list being edited, named by what it removes so each reads differently to
 * a screen reader. Every inline remove is built from this, so they cannot drift.
 */
export function RemoveButton({ what, onClick }: { what: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" className="rj-btn rj-secondary rj-small" aria-label={`Remove ${what}`} onClick={onClick}>
      Remove
    </button>
  );
}

export function TextInput({ value, onChange, placeholder, onBlur, label }: { value: string; onChange: (v: string) => void; placeholder?: string; onBlur?: () => void; label?: string }) {
  return <input type="text" aria-label={label} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />;
}

export function TextArea({ value, onChange, rows = 3, placeholder, label, grows }: { value: string; onChange: (v: string) => void; /** As high as its words, from one line. */ grows?: boolean; rows?: number; placeholder?: string; label?: string }) {
  // The game's [NEWLINE] shows as a line break; while it is typed in, the box shows what was typed.
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <textarea
      aria-label={label}
      value={typing === value ? value : typedText(value)}
      rows={grows ? 1 : rows}
      className={grows ? 'fc-grows' : undefined}
      placeholder={placeholder}
      onChange={(e) => {
        setTyping(e.target.value);
        onChange(e.target.value);
      }}
      onBlur={() => setTyping(null)}
    />
  );
}

/**
 * What an empty optional field means, in words. Most editors copy a row from the
 * game, so a blank keeps the original's value; an editor that authors a new row
 * (a technology) wraps itself in a provider saying the game's default is used.
 */
export const BlankMeaning = createContext({ choice: WORDS.keep(), box: WORDS.keep() });
/** The meaning for a row authored from nothing: a blank writes nothing and the game's default applies. One object, so a provider's value never changes between renders. */
export const NO_BASE_BLANK = { choice: WORDS.noBase, box: WORDS.noBase };
export const useBlankMeaning = () => useContext(BlankMeaning);

/**
 * Number input. With `allowEmpty`, a blank box means "keep the cloned/default
 * value" (null). Without it the box is required. What the box cannot take (a
 * number outside `min`/`max`, a fraction when `integer` is set, nothing where a
 * number is needed) is never stored and never becomes another number: while it
 * is typed the box is marked invalid, and on leaving the box the value it had
 * before the typing comes back, with a line that says so until the next edit.
 */
export function NumberInput({
  value,
  onChange,
  allowEmpty,
  min,
  max,
  label,
  integer,
  placeholder,
  commitOnBlur,
  why,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  allowEmpty?: boolean | undefined;
  min?: number | undefined;
  max?: number | undefined;
  label?: string | undefined;
  /** Whole numbers only (most game columns are integers). */
  integer?: boolean | undefined;
  /** Placeholder for a blank box, for example the value a blank keeps: "Keep (8)". */
  placeholder?: string | undefined;
  /**
   * Keep what is typed until the box loses focus, then save it: for a box whose saved value is rounded to one the game
   * can hold (tiles per move), so the text does not change under the typing.
   */
  commitOnBlur?: boolean | undefined;
  /** Why the limits are the game's (a column's `limitWhy`), said with "Not saved" when a draft breaks them. */
  why?: string | undefined;
}) {
  const blank = useBlankMeaning();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === null ? '' : String(value));
  const fits = (n: number) => (min === undefined || n >= min) && (max === undefined || n <= max) && (!integer || Number.isInteger(n));
  // The value before this typing: a number on the way to one refused ("99" of "999") is stored, and must not stay.
  const before = useRef<{ value: number | null } | null>(null);
  const [refused, setRefused] = useState<{ typed: string; kept: number | null } | null>(null);
  const invalid = draft !== null && (draft === '' ? !allowEmpty : !(Number.isFinite(Number(draft)) && fits(Number(draft))));
  const range = numberRule(min, max, integer);
  const rule = range && withMinus(range);
  const ruleId = useId();
  // The rule describes the box (aria-describedby, the same on every render so a
  // Field's own note id added beside it is kept); it shows while the draft
  // breaks it, since such a draft is never saved.
  const take = (raw: string) => {
    const n = Number(raw);
    if (Number.isFinite(n) && fits(n) && !commitOnBlur) {
      setDraft(null);
      onChange(n);
    } else {
      setDraft(raw);
    }
  };
  const input = (
    <input
      type="number"
      data-draft={draft === null ? undefined : ''}
      aria-label={label}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={rule ? ruleId : undefined}
      value={shown}
      min={min}
      max={max}
      step={integer ? 1 : 'any'}
      placeholder={allowEmpty ? (placeholder ?? blank.box) : placeholder}
      onFocus={() => { before.current ??= { value }; }}
      onChange={(e) => {
        before.current ??= { value };
        setRefused(null);
        const raw = e.target.value;
        if (raw === '') {
          // A partial number such as "-" has no value yet. Treating it as a deliberate
          // clear would drop a newly added goal before the user can type its digits.
          if (allowEmpty && !e.target.validity.badInput) {
            setDraft(null);
            onChange(null);
          } else {
            setDraft('');
          }
          return;
        }
        take(raw);
      }}
      onPaste={(e) => {
        // The app's own words have a real minus sign ("−1"), which the browser drops from a number box.
        const pasted = e.clipboardData.getData('text').trim();
        if (!/^\u2212[\d.]+$/.test(pasted)) return;
        e.preventDefault();
        before.current ??= { value };
        setRefused(null);
        take(pasted.replace('\u2212', '-'));
      }}
      onBlur={() => {
        const had = before.current ?? { value };
        before.current = null;
        if (draft === null) return;
        setDraft(null);
        if (invalid || draft === '') {
          if (had.value !== value) onChange(had.value);
          setRefused({ typed: draft, kept: had.value });
        } else if (Number(draft) !== value) onChange(Number(draft));
      }}
    />
  );
  // A range is worth hearing before typing; "A whole number." alone is not
  // (nearly every box is one), so it is said only when a draft breaks it. The
  // span stays either way, so the box's description list never changes.
  const rangeOnly = min !== undefined || max !== undefined;
  const ruleWords = rule && `${rule[0]!.toLowerCase()}${why ? `${rule.slice(1, -1)}: ${why}.` : rule.slice(1)}`;
  const said = refused && refused.kept === value ? refusedWords(refused, ruleWords) : undefined;
  return (
    <>
      {input}
      {(rule || said) && (
        <span id={ruleId} className={invalid || said ? 'rj-error' : 'rj-visually-hidden'}>
          {invalid ? `Not saved: ${ruleWords ?? 'type a number.'}` : (said ?? (rangeOnly ? rule : ''))}
        </span>
      )}
    </>
  );
}

/** What a number box says once it has put its value back: "9999 was not saved, so this is still 3. Type a whole number of 20 or less." */
function refusedWords({ typed, kept }: { typed: string; kept: number | null }, rule: string | undefined): string {
  const still = kept === null ? 'the box is still empty' : withMinus(`this is still ${kept}`);
  return `${typed === '' ? 'No number was typed' : `${typed} was not saved`}, so ${still}. Type ${rule ?? 'a number.'}`;
}

/**
 * The rule a number box keeps, in words: "A whole number from 1 to 12.",
 * "A number of 0 or more.", "A whole number." Undefined when any number goes.
 */
function numberRule(min: number | undefined, max: number | undefined, integer: boolean | undefined): string | undefined {
  const kind = integer ? 'A whole number' : 'A number';
  if (min !== undefined && max !== undefined) return `${kind} from ${min} to ${max}.`;
  if (min !== undefined) return `${kind} of ${min} or more.`;
  if (max !== undefined) return `${kind} of ${max} or less.`;
  return integer ? `${kind}.` : undefined;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectGroup {
  label: string;
  options: SelectOption[];
}

/**
 * Only compare folded strings, never store them. Treat UNIT_WARRIOR,
 * "unit warrior" and "unit-warrior" as the same code, and Satrap's as Satrap’s.
 */
export function foldSearch(s: string): string {
  return foldText(plainSigns(s), { transliterate: false }).replace(/[-_\s]/g, '');
}

/** Another name players know a game item by ("Christianity", which the game shows as Catholicism), for a search only; '' for none. */
export const otherName = (type: string | undefined): string => (type && DB_OTHER_NAMES[type]) || '';

/** Whether a choice of a list is what was typed (`q`, folded): by its label, its game name (UNIT_WARRIOR) or another name. */
export const choiceMatches = (o: { value: string; label: string }, q: string): boolean =>
  [o.label, o.value, otherName(o.value)].some((name) => foldSearch(name).includes(q));

/**
 * The choices whose whole name was typed (`q`, folded): by the label; else by the label without what the app adds to a
 * name ("Inquisitor (Gods and Kings or Brave New World)", "Atlatlist — Maya’s unique Archer"); else by the game name or another name.
 */
function choicesNamed<T extends { value: string; label: string }>(choices: readonly T[], q: string): T[] {
  if (!q) return [];
  const ways: ((o: T) => string[])[] = [(o) => [o.label], (o) => [o.label.split(/ \(| — /)[0]!], (o) => [o.value, otherName(o.value)]];
  for (const names of ways) {
    const found = choices.filter((o) => names(o).some((n) => foldSearch(n) === q));
    if (found.length) return found;
  }
  return [];
}

/** A key for each choice of a list of boxes: its value, and which time it comes, since two items of the mod with one name have one value. */
export function choiceKeys(values: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return values.map((v) => {
    const nth = seen.get(v) ?? 0;
    seen.set(v, nth + 1);
    return nth ? `${v} ${nth}` : v;
  });
}

export const SEARCHABLE_THRESHOLD = 8;

export function Select({
  value,
  onChange,
  options = [],
  groups,
  allowEmpty,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options?: SelectOption[];
  /** Optional labelled option groups, rendered after the flat options. */
  groups?: SelectGroup[] | undefined;
  allowEmpty?: string | undefined;
  /** Accessible name, for a box with no visible Field label (a row in a list). */
  label?: string | undefined;
}) {
  // A stored value it does not offer is shown as it is: a plain select would show its first choice, as if that were set.
  const offered = (value === '' && allowEmpty !== undefined) || [...options, ...(groups ?? []).flatMap((g) => g.options)].some((o) => o.value === value);
  const total = options.length + (groups?.reduce((n, g) => n + g.options.length, 0) ?? 0);
  if (total >= SEARCHABLE_THRESHOLD) {
    return <Combobox value={value} onChange={onChange} options={options} groups={groups} allowEmpty={allowEmpty} label={label} />;
  }
  const renderOptions = (opts: SelectOption[]) =>
    // By place: two items of the mod can have one name, and then one value.
    opts.map((o, i) => (
      <option key={i} value={o.value}>
        {o.label}
      </option>
    ));
  return (
    <select aria-label={label} className={value === '' ? 'fc-unset' : undefined} value={value} onChange={(e) => onChange(e.target.value)}>
      {allowEmpty !== undefined && <option value="">{allowEmpty}</option>}
      {!offered && <option value={value} disabled={value === ''}>{value || 'Choose…'}</option>}
      {renderOptions(options)}
      {groups?.map((g, i) =>
        g.options.length > 0 ? (
          <optgroup key={i} label={g.label}>
            {renderOptions(g.options)}
          </optgroup>
        ) : null
      )}
    </select>
  );
}

/**
 * Searchable single-select for the large Civ V reference lists (units,
 * buildings, promotions, resources, …) that are unwieldy as plain dropdowns.
 * Same `value`/`onChange` contract as {@link Select}, so it is a drop-in for big
 * option sets. A click, an arrow or typing opens its list; the focus alone does
 * not, so Tab through a form lays no list over it. Type to filter by label; Enter,
 * or a press let go on a choice, takes it. Escape closes the list and drops what was
 * typed. Leaving the box takes a choice whose whole name was typed; any other text is
 * dropped, which is said to a screen reader (a line in sight would move the button being pressed).
 */
function Combobox({
  value,
  onChange,
  options = [],
  groups,
  allowEmpty,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options?: SelectOption[];
  groups?: SelectGroup[] | undefined;
  allowEmpty?: string | undefined;
  label?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  /** What was typed when the box was left, where it was no choice's name. */
  const [dropped, setDropped] = useState('');
  const [manualHighlight, setHighlight] = useState<number | null>(null);
  const listId = useId();
  const fieldNameId = useContext(FieldNameId);
  const inputRef = useRef<HTMLInputElement>(null);

  // Escape and keyboard selection leave focus here. Select the restored text
  // so the next keystroke starts a search instead of extending the prompt.
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!open && input && input === document.activeElement) input.select();
  }, [open]);

  const sections: SelectGroup[] = [];
  if (options.length) sections.push({ label: '', options });
  for (const g of groups ?? []) if (g.options.length) sections.push(g);

  const selectedLabel = sections.flatMap((s) => s.options).find((o) => o.value === value)?.label ?? (value || allowEmpty || '');

  // Matches the label, another name for it or its game name (UNIT_WARRIOR), ignoring
  // case, accents, and underscores versus spaces, so "unit warrior",
  // "UNIT_WARRIOR" and "warrior" all find the Warrior.
  const q = foldSearch(query);
  const matches = (o: SelectOption) => !q || choiceMatches(o, q);
  const visibleSections = sections.map((s) => ({ label: s.label, options: s.options.filter(matches) })).filter((s) => s.options.length);
  const showEmpty = allowEmpty !== undefined && (!q || foldSearch(allowEmpty).includes(q));

  // Flat list of pickable values in display order, for keyboard navigation.
  const flat: SelectOption[] = [
    ...(showEmpty ? [{ value: '', label: allowEmpty! }] : []),
    ...visibleSections.flatMap((s) => s.options),
  ];

  // Typing “Scout” should highlight Scout even when Pathfinder mentions it first.
  // Keep the groups in place and let arrow keys override the suggested match.
  // With the search emptied it is the value set now, so Enter changes nothing.
  const highlight = manualHighlight ?? (q ? Math.max(0, flat.indexOf(choicesNamed(flat, q)[0]!)) : flat.findIndex((o) => o.value === value));

  // Before it is painted: under the box, or over it where there is more room, and no higher than that room, so its end and
  // its own scrolling are always in reach.
  const [at, setAt] = useState<React.CSSProperties>({});
  useLayoutEffect(() => {
    const box = inputRef.current;
    if (!open || !box) return;
    setAt(listPlace(box.getBoundingClientRect(), roomOf(box)));
  }, [open]);

  // Keep the highlighted item in view inside the list (the list
  // shows the chosen item on open, and keyboard moves never hide it).
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const item = listRef.current?.querySelector<HTMLElement>(`[id="${listId}-${highlight}"]`);
    if (!item) return;
    // Its group's heading stays at the top of the list and would lie over it.
    const heading = item.closest('[role=group]')?.querySelector<HTMLElement>('.rj-popover-group');
    item.style.scrollMarginTop = `${heading?.offsetHeight ?? 0}px`;
    item.scrollIntoView?.({ block: 'nearest' });
  }, [open, highlight, listId, q, at]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const pick = (v: string) => {
    onChange(v);
    close();
  };
  /** Opens the list at the chosen item. A value that is not one of the options highlights nothing, so Enter cannot replace it by accident. */
  const openAtChosen = () => {
    setOpen(true);
    setDropped('');
    setHighlight(flat.findIndex((o) => o.value === value));
  };
  /** The box is left: a choice's whole name is that choice, unless two have the name. */
  const leave = () => {
    if (!open) return;
    close();
    if (!q) return;
    const named = [...new Set(choicesNamed(flat, q).map((o) => o.value))];
    if (named.length !== 1) setDropped(query.trim());
    else if (named[0] !== value) onChange(named[0]!);
  };

  // Escape closes what was opened last, this list or a tip (tipKeep.ts); a tip under the box makes room for the list.
  const closeNow = useRef(close);
  closeNow.current = close;
  useEffect(() => (open && inputRef.current ? listOpened(inputRef.current, () => closeNow.current()) : undefined), [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      // Close the list and put back the chosen label, but keep focus in the box
      // (blurring sent it to the page body). With the list already closed, let
      // Escape go on to whatever holds the box (a dialog closes).
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openAtChosen();
        return;
      }
      setHighlight(Math.min(highlight + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) openAtChosen();
      else setHighlight(Math.max(highlight - 1, 0));
    } else if (e.key === 'Enter' && open) {
      // Never the form's while the list is open.
      e.preventDefault();
      if (flat[highlight]) pick(flat[highlight]!.value);
    }
  };

  let runningIndex = 0;
  const optionButton = (o: SelectOption) => {
    const idx = runningIndex++;
    return (
      <button
        type="button"
        // By place: two items of the mod can have one name, and then one value.
        key={idx}
        id={`${listId}-${idx}`}
        role="option"
        tabIndex={-1}
        aria-selected={idx === highlight}
        className="rj-item"
        // On letting go, so a press can be taken back by moving away. The list keeps the focus in the box meanwhile.
        onClick={() => pick(o.value)}
      >
        {o.label}
      </button>
    );
  };

  return (
    <div className="rj-anchor rj-box rj-typeahead fc-combobox">
      <input
        type="text"
        className="rj-input rj-select"
        ref={inputRef}
        role="combobox"
        data-draft={open && query ? '' : undefined}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open && flat.length > 0 ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && flat[highlight] ? `${listId}-${highlight}` : undefined}
        value={open ? query : selectedLabel}
        placeholder={selectedLabel || allowEmpty}
        onClick={() => {
          if (!open) openAtChosen();
        }}
        // Selected, so the first letter typed starts a search instead of extending the name.
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setDropped('');
          setHighlight(null);
        }}
        // A press in the list never takes the focus, so only a real change of it reaches here.
        onBlur={leave}
        onKeyDown={onKeyDown}
      />
      {!open && <span aria-hidden="true" className={value === '' ? 'rj-input rj-select rj-typeahead-words fc-unset' : 'rj-input rj-select rj-typeahead-words'}>{selectedLabel}</span>}
      <span role="status" className="rj-visually-hidden">{open ? (flat.length === 0 ? WORDS.noMatch(query) : '') : dropped && WORDS.nothingChosen(dropped, selectedLabel)}</span>
      {open && (
        // A press on a heading or the padding keeps the focus in the box, or the list would close.
        <div className="rj-popover fc-picker-list" tabIndex={-1} ref={listRef} style={at} onMouseDown={(e) => e.preventDefault()}>
          {flat.length === 0 ? (
            <div className="rj-none" aria-hidden="true">{WORDS.noMatch(query)}</div>
          ) : (
            <div id={listId} role="listbox" aria-labelledby={label ? undefined : fieldNameId}
              aria-label={label || (fieldNameId ? undefined : 'Options')}>
              {showEmpty && optionButton({ value: '', label: allowEmpty! })}
              {visibleSections.map((s, si) =>
                s.label ? (
                  <div key={si} role="group" aria-labelledby={`${listId}-g${si}`}>
                    <div className="rj-popover-group" id={`${listId}-g${si}`}>
                      {s.label}
                    </div>
                    {s.options.map(optionButton)}
                  </div>
                ) : (
                  <div key="__flat__" role="presentation">
                    {s.options.map(optionButton)}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, ariaLabel, describedBy, disabled }: { disabled?: boolean | undefined; checked: boolean; onChange: (v: boolean) => void; label: string; /** A fuller name than the words shown (which list it is in). */ ariaLabel?: string | undefined; /** The id of the note that explains it. */ describedBy?: string | undefined }) {
  return (
    <label className="rj-check">
      <input type="checkbox" checked={checked} aria-label={ariaLabel} aria-describedby={describedBy} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/**
 * One card of a choice between a few: its words, and what choosing it means. Named by its words and told more by its hint;
 * its value is the words too, since some screen readers say an input's value instead of its name.
 */
export function ChoiceCard({ group, label, hint, checked, onChoose, fieldKey }: { /** The same for all cards of one choice. */ group: string; label: string; hint: string; checked: boolean; onChoose: () => void; /** Where a problem about this card leads. */ fieldKey?: string | undefined }) {
  const hintId = useId();
  return (
    <label className="rj-choice-card" data-field={fieldKey}>
      <input type="radio" name={group} value={label} aria-label={label} aria-describedby={hintId} checked={checked} onChange={onChoose} />
      <span>
        <strong>{label}</strong>
        <span className="rj-desc" id={hintId}>{hint}</span>
      </span>
    </label>
  );
}

/** Tick boxes in columns, scrolling on their own when they are many; it opens at the first ticked one. */
export function TickGrid({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useChosenInView(ref);
  return <div className="checkbox-grid" tabIndex={0} ref={ref}>{children}</div>;
}

export function toHex(c: RGBColor): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

/**
 * Parse a typed hex colour into an {@link RGBColor}, or null when it isn't a
 * complete colour yet (so partial typing doesn't clobber the value). Accepts an
 * optional leading '#' and either 3-digit shorthand (#abc) or full 6-digit form.
 */
export function parseHex(input: string): RGBColor | null {
  let s = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split('').map((ch) => ch + ch).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16) };
}

/** True when `input` is a full six-digit hex (optional '#'), i.e. safe to commit mid-typing. */
function isFullHex(input: string): boolean {
  return /^[0-9a-fA-F]{6}$/.test(input.trim().replace(/^#/, ''));
}

/**
 * Colour picker with both a native swatch and an editable hex field, so a value
 * can be dialled in visually or pasted/typed exactly (e.g. a brand hex like
 * #336699). While the field is being edited a local `draft` is the source of
 * truth (so our own commits never rewrite what is being typed); when not
 * editing it falls back to the canonical `#rrggbb` of the value, which also
 * picks up external changes (the swatch, "copy a base civ's colors").
 *
 * Only a *complete* six-digit hex is committed per keystroke. Three-digit
 * shorthand (#abc) is resolved on blur instead, so typing the sixth-digit color
 * #336699 isn't grabbed at the three-digit prefix #336 and expanded out from
 * under the cursor.
 */
export function ColorInput({
  value,
  onChange,
  label,
}: {
  value: RGBColor;
  onChange: (v: RGBColor) => void;
  /** What the colour is ("Primary colour"), so its two boxes have names of their own. */
  label?: string | undefined;
}) {
  const hex = toHex(value);
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? hex;
  return (
    <span className="rj-colour rj-box">
      <input
        type="color"
        aria-label={label}
        value={hex}
        onChange={(e) => {
          setDraft(null);
          onChange(parseHex(e.target.value)!);
        }}
      />
      <input
        type="text"
        className="rj-input rj-hex"
        data-draft={draft === null || draft === hex ? undefined : ''}
        value={shown}
        spellCheck={false}
        aria-label={label ? `${label} hex code` : 'Hex code'}
        placeholder="#336699"
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          // Commit only a complete six-digit hex while typing; shorthand waits
          // for blur so a three-digit prefix isn't mistaken for a finished color.
          if (isFullHex(next)) {
            const parsed = parseHex(next);
            if (parsed) onChange(parsed);
          }
        }}
        onBlur={() => {
          // Only what was typed is a change: leaving the box is none.
          const parsed = draft === null ? null : parseHex(draft);
          if (parsed && toHex(parsed) !== hex) onChange(parsed);
          setDraft(null);
        }}
      />
    </span>
  );
}

/**
 * PNG asset picker with thumbnail preview. Imports copy the file into the
 * project's assets folder so the project stays self-contained.
 */
export function IconPicker({
  assetId,
  onChange,
  hint,
  what,
  box,
  extra,
  importMore,
}: {
  assetId: string | null;
  /** A new image (with its record, as imported) or null when removed. */
  onChange: (assetId: string | null, imported?: ArtAsset, over?: Over) => void;
  hint?: string;
  /** Which picture it is, in words, when a tab has several pickers ("Import PNG for Leader portrait…"). */
  what?: string | undefined;
  /** The box's name where `what` is not given (its buttons need no name of their own), for what is said of a dropped picture. */
  box?: string | undefined;
  /** More ways in beside the import button, given what takes a chosen file and whether one is on its way. */
  importMore?: ((add: (files: FileList) => void, busy: boolean) => React.ReactNode) | undefined;
  /** More under the buttons for the imported image (a full picture's fit and its preview as exported: PicturePicker). */
  extra?: ((asset: ArtAsset, dataUrl: string | null) => React.ReactNode) | undefined;
}) {
  const { state, dispatch } = useAppState();
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  // The imported file is recorded but could not be read back (moved, deleted, damaged).
  const [readFailed, setReadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sayIfGone = useSayIfGone();
  const dropped = usePictureDrop(what ?? box ?? 'Icon', assetId, onChange, () => setError(null));
  // What was said of a picture that did not come in goes with the next that did, whichever way it came.
  useLayoutEffect(() => setError(null), [assetId]);
  const asset = state.project?.assets.find((a) => a.id === assetId) ?? null;
  // Remove takes its own button away: focus goes to the import button beside it, never to the page.
  const importRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    setDataUrl(null);
    setReadFailed(false);
    if (asset && state.projectDir) {
      window.fiveCam
        .readAssetDataUrl(state.projectDir, asset.fileName)
        .then((url) => {
          if (cancelled) return;
          if (url) setDataUrl(url);
          else setReadFailed(true);
        })
        .catch(() => {
          if (!cancelled) setReadFailed(true);
        });
    }
    return () => {
      cancelled = true;
    };
    // `asset` is re-derived via .find() every render (new identity each time), so
    // depending on it would re-fetch constantly. Its id is the real input — and
    // fileName is a pure function of id — so id + projectDir are the right deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset?.id, state.projectDir]);

  const importPng = async (): Promise<string | void> => {
    if (!state.projectDir) return;
    setError(null);
    try {
      const imported = await window.fiveCam.importAsset(state.projectDir);
      // Drawn at once, so a close that waited for the file saves it (exportsInFlight.ts).
      if (imported) flushSync(() => {
        dispatch({ type: 'addAsset', asset: imported, session: state.session });
        onChange(imported.id, imported);
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      sayIfGone(notImported(message));
      return notImported(message);
    }
  };
  /** What to say of an image that could not be imported. */
  const notImported = (message: string) => `The image could not be imported. ${failureWords(message).said ?? 'Check that the file can be opened in an image viewer and that you can write to the project folder, then try again.'}`;
  const why = error ? failureWords(error) : null;

  return (
    <div className="fc-icon-picker rj-box" aria-busy={dropped.busy} {...dropped.on}>
      <div className="fc-icon-thumb rj-checker">
        {dataUrl ? (
          <img src={dataUrl} alt={asset ? `Imported image ${asset.originalName}` : ''} onError={() => {
            // The file is there and is no picture any more.
            setDataUrl(null);
            setReadFailed(true);
          }} />
        ) : readFailed ? (
          <span className="rj-blank">Not readable</span>
        ) : asset ? null : (
          <span className="rj-blank">No image</span>
        )}
      </div>
      <div className="fc-icon-controls">
        <div className="fc-buttons">
          <button
            ref={importRef}
            type="button"
            className="rj-btn rj-secondary rj-small"
            onClick={() => trackFile(importPng())}
            aria-label={what ? `${asset ? 'Replace' : 'Import PNG for'} ${what}…` : undefined}
          >
            {asset ? 'Replace image…' : 'Import PNG…'}
          </button>
          {importMore?.(dropped.add, dropped.busy)}
          {asset && (
            <RemoveButton
              what={what ? `${what} image` : 'image'}
              onClick={() => {
                importRef.current?.focus();
                onChange(null);
              }}
            />
          )}
        </div>
        {asset && (
          <span className="fc-note">
            {asset.originalName} <code>{asset.width}×{asset.height}</code>
          </span>
        )}
        <span className="rj-error" role="status">
          {readFailed && "The imported image could not be read from the project folder. Import it again, or remove it."}
        </span>
        {asset && extra?.(asset, dataUrl)}
        {hint && <span className="fc-note"><Words text={hint} /></span>}
        <span className="rj-error" role="status">
          {error ? notImported(error) : dropped.error}
        </span>
        {dropped.busy && <span className="fc-note" role="status">Preparing the picture…</span>}
        {why?.technical && <TechnicalDetails text={why.technical} />}
      </div>
    </div>
  );
}
