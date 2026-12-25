import { useId, useRef, useState } from 'react';
import { WORDS } from '../../core/vocabulary';
import { foldSearch, SEARCHABLE_THRESHOLD } from './ui';

/** Filter the original objects, keeping an active search reachable if a removal shortens the list. */
export function useListSearch<T>(items: readonly T[], label: string, words: (item: T) => string) {
  const [keepOpen, setKeepOpen] = useState(false);
  const [query, setQuery] = useState('');
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const needle = foldSearch(query);
  const shown = needle ? items.filter(item => foldSearch(words(item)).includes(needle)) : items;
  const empty = !!needle && !shown.length;
  const search = items.length >= SEARCHABLE_THRESHOLD || query || keepOpen ? (
    <>
      <label className="rj-visually-hidden" htmlFor={id}>{label}</label>
      <input type="search" ref={input} id={id} onFocus={() => setKeepOpen(true)} onBlur={() => setKeepOpen(false)} placeholder={label} value={query} onChange={e => setQuery(e.target.value)} />
      <div role="status" className={empty ? 'rj-empty rj-inline' : 'rj-visually-hidden'}>
        {empty && WORDS.noMatch(query)}
      </div>
      {empty && <button type="button" className="rj-text-btn" onClick={() => {
        setQuery('');
        input.current?.focus();
      }}>Clear the search</button>}
    </>
  ) : null;
  return { shown, search, input, clear: () => setQuery(''), active: !!needle };
}
