import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAppState, useOffers } from '../../state';
import { beforeFirst, putBack, stepped, steppedBack, stillAsLeft } from './undoing';
import { quotedName } from '../../../../core/format';

/**
 * The place the choices below it are made at: an item and its area (a change pointed at another area is another place: a
 * unit's icon is not offered to a building), or a page. What they took out is kept by it in the app's state (state.tsx
 * `offers`), so it is there again when the item is: opening another item takes no Undo away, and the same press at two
 * items is offered back at both. Never in the saved project.
 */
export const ChoicePlace = createContext<string | null>(null);

type Next<T> = T | null | ((was: T | null) => T | null);

/** The latest reversal of one choice at this place (or at `at`), and how to keep another. */
export function useChoiceUndo<T>(key: symbol, at?: string) {
  const around = useContext(ChoicePlace);
  const place = at ?? around;
  const app = useOffers();
  // With no place around it (a part drawn alone), it lives as long as the part.
  const [own, setOwn] = useState<{ key: symbol; undo: T | null }>({ key, undo: null });
  const kept = place !== null && app ? { place, dispatch: app.dispatch } : null;
  const undo = kept ? ((app!.offers?.get(kept.place)?.get(key) as T | undefined) ?? null) : own.key === key ? own.undo : null;
  const remember = (next: Next<T>) => {
    if (kept) kept.dispatch({ type: 'rememberOffer', place: kept.place, key, next });
    else setOwn((was) => ({ key, undo: typeof next === 'function' ? (next as (was: T | null) => T | null)(was.key === key ? was.undo : null) : next }));
  };
  return [undo, remember] as const;
}

/** The same for a page's own record of what went (rules cleared, rules removed), which starts as `none`. */
export function useKept<T extends object>(key: symbol, none: T, at?: string) {
  const [kept, remember] = useChoiceUndo<T>(key, at);
  return [kept ?? none, (next: (was: T) => T) => remember((was) => next(was ?? none))] as const;
}

/**
 * What a choice took out, and the button that puts it back. The words sit in a live region that is on the page from the
 * start, so they are announced when they come; `onUndo` moves focus before the button goes. In a grid of fields, put it with
 * the controls, in one element: a child of the field's own would take the hint's place.
 */
export function UndoNote({ said, button, onUndo }: { said: string | undefined; button: string; onUndo: (button: HTMLButtonElement) => void }) {
  return (
    <div className="fc-undo">
      <p className="rj-note" role="status">{said}</p>
      {said && (
        <button type="button" className="rj-btn rj-secondary rj-small" onClick={(e) => onUndo(e.currentTarget)}>
          {button}
        </button>
      )}
    </div>
  );
}

/**
 * For a press that writes over several values at once (a difficulty's bonuses, every pacing percent): `replace` is told
 * what it leaves and the words for it, `said` is those words while anything of it can still be put back, and `back`
 * gives the values with that done. A value changed since the press stays as it is; with `whole`, for values that are one
 * thing (a square's column and row), one changed since ends the offer. `now`: the values it writes, each under a name,
 * `undefined` for one not set.
 */
export function useReplaced<T extends object>(key: symbol, now: T, whole = false): { said: string | undefined; replace: (left: T, words: string) => void; back: () => T } {
  const [undo, remember] = useChoiceUndo<{ was: T; left: T; words: string }>(key);
  const parts = (v: T) => v as Record<string, unknown>;
  const open = undo ? stillAsLeft(parts(undo.was), parts(undo.left), parts(now)) : [];
  // Every value of it, those the press left as they were too: the other half of a square moved since is another square.
  const offered = open.length > 0 && (!whole || stillAsLeft(parts(undo!.left), parts(now), parts(now)).length === 0);
  return {
    said: offered ? undo!.words : undefined,
    replace: (left, words) => {
      // The same press again changes nothing: what the first one took stays on offer. Another press after it: what was
      // there before the first (undoing.ts `beforeFirst`).
      if (stillAsLeft(parts(now), parts(left), parts(left)).length > 0) remember({ was: whole && !offered ? now : beforeFirst(undo, now), left, words });
    },
    back: () => {
      const next = undo ? putBack(undo.was, undo.left, now) : now;
      remember(null);
      return next;
    },
  };
}

type Files = Readonly<Record<string, string | null | undefined>>;
type Values = Readonly<Record<string, unknown>>;
const NONE: Values = {};
const idsOf = (files: Files) => Object.values(files).filter((id): id is string => !!id);

/** What a box of files holds: the files, what belongs to them, and what the same press may set besides. */
interface Held { files: Files; fits: Values; beside: Values }
const sameHeld = (a: Values, b: Values) => stillAsLeft(a, b, b).length === 0;

/**
 * A picture or recording taken out or replaced, however that was done (Remove, another file, the designer) and whether
 * its tab was open then or not (a slow one lands after it was left): what went, and the button that puts it back.
 * `files`: the ids it watches, each under its place, `undefined` for none. The first is the box's own; the others are what the
 * same press may set with it (a civilization's map symbol with its icon): one of those changed alone is offered at its own
 * box, not here, and one changed since stays; `fits`: what belongs to them (a picture's crop),
 * given back with them always; `beside`: what the same press may set but is a choice of its own (an icon's colours), of
 * which one changed since stays. Each one that went stays on offer, the latest first, under its file's name where there
 * are several; what an Undo takes out is offered in turn. The files stay in the project folder while the project is open
 * (state.tsx keeps every file an edit takes out).
 */
export function PutBackFile({ name, what, files, fits = NONE, beside = NONE, onPutBack }: {
  name: string; what: 'picture' | 'recording'; files: Files; fits?: Values; beside?: Values;
  onPutBack: (back: Held) => void;
}) {
  const assets = useAppState().state.project?.assets;
  const [steps, remember] = useChoiceUndo<{ was: Held; to: Files; left: Values }[]>(Symbol.for(`${what} at ${name}`));
  const [seen, see] = useChoiceUndo<Held>(Symbol.for(`${what} seen at ${name}`));
  const undone = useRef(false);
  const now = { files, fits, beside };
  const own = Object.keys(files)[0]!;
  /** The files with that step undone: its own, and each beside it that is as the press left it. */
  const undoing = (s: { was: Held; to: Files }): Files => {
    const back = stillAsLeft(s.was.files, s.to, files);
    return Object.fromEntries(Object.keys(files).map((k) => [k, k === own || back.includes(k) ? s.was.files[k] : files[k]]));
  };
  useEffect(() => {
    if (seen && sameHeld(seen.files, files) && sameHeld(seen.fits, fits) && sameHeld(seen.beside, beside)) return;
    const gone = seen ? idsOf(seen.files).filter((id) => !idsOf(files).includes(id)) : [];
    // Put back by the button below: it has seen to the steps itself.
    if (gone.length > 0 && !undone.current && (seen!.files[own] ?? null) !== (files[own] ?? null)) remember((all) => stepped(all?.filter((s) => !sameHeld(s.was.files, seen!.files)) ?? null, { was: seen!, to: files, left: beside }));
    undone.current = false;
    see(now);
  });
  // One that is there again by itself (chosen anew) is nothing to put back.
  const offered = steps?.filter((s) => (s.was.files[own] ?? null) !== (files[own] ?? null)) ?? [];
  const top = offered.at(-1);
  const back = top && undoing(top);
  const held = back && idsOf(back).filter((id) => !idsOf(files).includes(id))[0];
  const called = offered.length > 1 && assets?.find((a) => a.id === held)?.originalName;
  const replaced = !!top && Object.entries(back!).some(([k, id]) => !!id && !!files[k] && id !== files[k]);
  return (
    <UndoNote
      said={top ? (replaced ? `The ${what} that was here before was replaced.` : `The ${what} was removed.`) : undefined}
      button={called ? `Undo: put back the ${what} ${quotedName(called)}` : `Undo: put back the ${what}`}
      onUndo={(button) => {
        button.closest('.rj-field')?.querySelector<HTMLElement>('button:not(.rj-help)')?.focus();
        undone.current = true;
        remember(steppedBack(offered, idsOf(files).length ? { was: now, to: back!, left: top!.was.beside } : null));
        onPutBack({ files: back!, fits: top!.was.fits, beside: putBack(top!.was.beside, top!.left, beside) });
      }}
    />
  );
}
