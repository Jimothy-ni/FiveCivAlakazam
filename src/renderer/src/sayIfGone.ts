import { useLayoutEffect, useRef } from 'react';
import { closingWaits } from './exportsInFlight';
import { useAppState } from './state';

/**
 * For work that goes on after its box is left (a picture being read): says `words` over the editor when the box they
 * would stand in is gone. While something waits to close, the question it asks says them (exportsInFlight.ts).
 */
export function useSayIfGone(): (words: string) => void {
  const { state, dispatch } = useAppState();
  const { session } = state;
  const here = useRef(true);
  useLayoutEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);
  return (words) => {
    if (!here.current && !closingWaits()) dispatch({ type: 'showNotice', text: words, session });
  };
}
