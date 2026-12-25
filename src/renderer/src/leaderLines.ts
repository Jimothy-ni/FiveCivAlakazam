/**
 * The game leaders' own words, read by the main process (in a worker thread) from the user's own Civilization V
 * install (src/main/civ5Game.ts; 5CAM never ships them), asked for only when a list first needs them. A found answer
 * is kept for the session; a not-found one is not, so "Look again" (or the next list that needs them) asks again: the
 * game's drive may have been connected, or Steam started, since.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LeaderLinesResult, LeaderLinesWhy } from '../../core/schema/leaderDialog';
import type { FiveCamApi } from '../../preload/api';

/** A found answer, or one on its way, per bridge (a test's fake bridge gets its own). */
const answers = new WeakMap<object, Promise<LeaderLinesResult>>();

function ask(api: FiveCamApi | undefined): Promise<LeaderLinesResult> {
  if (!api?.leaderLines) return Promise.resolve({ found: false, why: 'noBridge' });
  const kept = answers.get(api);
  if (kept) return kept;
  const p = api.leaderLines().catch((): LeaderLinesResult => ({ found: false, why: 'failed' }));
  answers.set(api, p);
  void p.then((r) => {
    if (!r.found && answers.get(api) === p) answers.delete(api);
  });
  return p;
}

interface LeaderLinesState {
  /** The answer, once it came; undefined while it is on its way or not wanted. */
  result: LeaderLinesResult | undefined;
  /** True while the read is on its way. */
  loading: boolean;
  /** True when "Look again" gave the same "not found" as before. */
  same: boolean;
  /** Ask again (after a not-found answer). */
  again: () => void;
}

/** The leaders' words when `want` (a list that quotes them is shown). */
export function useLeaderLines(want: boolean): LeaderLinesState {
  const [result, setResult] = useState<LeaderLinesResult | undefined>(undefined);
  const [round, setRound] = useState(0);
  const [loading, setLoading] = useState(false);
  const [same, setSame] = useState(false);
  const before = useRef<LeaderLinesResult | undefined>(undefined);
  useEffect(() => {
    if (!want) return;
    let live = true;
    setLoading(true);
    void ask((window as { fiveCam?: FiveCamApi }).fiveCam).then((r) => {
      if (!live) return;
      const was = before.current;
      setSame(round > 0 && !!was && !was.found && !r.found && was.why === r.why);
      before.current = r;
      setResult(r);
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [want, round]);
  const again = useCallback(() => setRound((n) => n + 1), []);
  return { result, loading, same, again };
}

/** The folder separator of the user's system, for the path the note names. */
const SEP = typeof navigator !== 'undefined' && /Win/i.test(navigator.platform || navigator.userAgent) ? '\\' : '/';
const GAME_PATH = ['steamapps', 'common', "Sid Meier's Civilization V"].join(SEP);

/** Why there are no words, and what to do, in plain words, per reason. */
const WHY: Readonly<Record<LeaderLinesWhy, { why: string; todo: string }>> = {
  notInLibraries: {
    why: `5CAM did not find Civilization V in your Steam libraries (it looks for ${GAME_PATH} in each, and on Windows in Steam’s own folder).`,
    todo: 'If the game is on a drive that is not connected, connect it; if Steam has not run on this computer yet, start it once. Then choose Look again.',
  },
  noDialogue: {
    why: '5CAM found the game’s folder, but there are no leader dialogue files in it.',
    todo: 'In Steam, check the game’s files (its Properties, Installed Files, Verify integrity), then choose Look again.',
  },
  unreadable: {
    why: '5CAM found the game’s folder, but could not read its leader dialogue files.',
    todo: 'Check that your user account can open the game’s folder, then choose Look again.',
  },
  tooSlow: {
    why: 'Reading the game’s files took too long, so 5CAM stopped.',
    todo: 'If the game is on a slow or network drive, wait until it is ready, then choose Look again.',
  },
  failed: {
    why: 'Reading the game’s files went wrong, so 5CAM stopped.',
    todo: 'Choose Look again; if it happens again, check the game’s files in Steam.',
  },
  noBridge: {
    why: 'This window has no way to read files on your computer (it is the web preview, not the app).',
    todo: 'Open the project in the 5CAM app to see them.',
  },
};

/** What a beginner reads when the game's words cannot be shown: why (this time), what to do, and that nothing is lost. */
export function noGameWords(why: LeaderLinesWhy, same: boolean): string {
  const w = WHY[why] ?? WHY.failed;
  return `${same ? 'Looked again: no change. ' : ''}The game’s own words are shown when 5CAM can find your Civilization V install. ${w.why} ${w.todo} Nothing is lost meanwhile: each of the game’s lines is counted, and Remove still works.`;
}

/** Whether "Look again" can do anything for this reason. */
export const canLookAgain = (why: LeaderLinesWhy): boolean => why !== 'noBridge';

/** What shows while the words are read. */
export const READING_GAME_WORDS = 'Reading the leader’s words from your Civilization V install…';
