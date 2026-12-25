/**
 * "Icons and colours for “Help text”", under a long text box: the codes the game turns into an icon or a colour, each by what
 * it shows. A press puts the code where the caret is, so a beginner needs no list of codes from elsewhere.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { TEXT_CODES, withCode, type TextCode } from '../../../../core/schema/textCodes';
import { LazyDisclosure } from '../../ui';
import { Terms } from '../../terms';

/** `children` is the text box (in its Field); `name` its label, so each button says which text it writes in. */
export function WithTextCodes({ value, onChange, name, children }: { value: string; onChange: (v: string) => void; name: string; children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const caret = useRef<number | null>(null);
  const box = () => wrap.current?.querySelector('textarea') ?? null;
  // Once the box holds the new text, the caret goes after the code, and typing goes on there.
  useLayoutEffect(() => {
    if (caret.current === null) return;
    const at = caret.current;
    caret.current = null;
    const el = box();
    el?.focus();
    el?.setSelectionRange(at, at);
  }, [value]);
  const put = (c: TextCode) => {
    const el = box();
    // A box not used yet has its caret at the start: the code goes to the end of what is written.
    const used = !!el && el.dataset.used === 'yes';
    // As the box shows it, which its caret counts in.
    const shown = el?.value ?? value;
    const next = withCode(shown, used ? el.selectionStart : shown.length, used ? el.selectionEnd : shown.length, c);
    caret.current = next.caret;
    if (el) el.dataset.used = 'yes';
    onChange(next.text);
  };
  return (
    <div
      ref={wrap}
      className="fc-through"
      onFocus={(e) => {
        if (e.target instanceof HTMLTextAreaElement) e.target.dataset.used = 'yes';
      }}
    >
      {children}
      <LazyDisclosure summary={`Icons and colours for “${name}”`} ofBox>
        {() => (
          <>
            <p className="rj-note"><Terms>Press one to put its code in the text above. The game shows the icon or the colour in its place. For a new line, press Enter; an empty line starts a new paragraph.</Terms></p>
            {TEXT_CODES.map((g) => (
              <div key={g.heading} role="group" aria-label={`${g.heading} for ${name}`} className="fc-text-codes">
                {g.codes.map((c) => (
                  <button key={c.code} type="button" className="rj-btn rj-secondary rj-small" title={c.end ? `${c.code} … ${c.end}` : c.code} aria-label={`Put in ${c.label}, in ${name}`} onClick={() => put(c)}>
                    {c.label}
                  </button>
                ))}
              </div>
            ))}
          </>
        )}
      </LazyDisclosure>
    </div>
  );
}
