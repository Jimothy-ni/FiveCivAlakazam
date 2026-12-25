/**
 * "Show game names": the game's own
 * names for things (the table behind a box, "(Modders: Building_FreeUnits)";
 * a database id, BUILDING_MARKET; a game rule's name) help a modder and
 * puzzle a beginner. They are hidden unless this one app-wide switch is on.
 * Remembered in the renderer's local storage, like the export profile: the
 * main process's settings file has no call for it.
 *
 * Every hint goes through a Field (ui.tsx), which drops the "(Modders: …)" suffix
 * here ({@link withoutGameNames}), so the text that adds it needs no change.
 */

import { useSyncExternalStore } from 'react';

const KEY = 'fivecam.showGameNames';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage?.getItem(KEY) === '1';
  } catch {
    // Storage refused: the names stay hidden, as on a first launch.
    return false;
  }
}

let current: boolean | null = null;

/** Whether the game's own names are shown. */
function showGameNames(): boolean {
  if (current === null) current = typeof window === 'undefined' ? false : read();
  return current;
}

/** Turn the game's own names on or off everywhere, and remember it. */
export function setShowGameNames(on: boolean): void {
  current = on;
  try {
    window.localStorage?.setItem(KEY, on ? '1' : '0');
  } catch {
    // Not remembered this time; it still applies now.
  }
  for (const l of listeners) l();
}

/** The switch's value; the caller re-renders when it changes. */
export function useShowGameNames(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    showGameNames,
    () => false
  );
}

/** A "(Modders: …)" suffix or aside. */
const MODDERS = /\s*\(Modders: [^)]*\)/g;

/** `text` without its "(Modders: …)" asides. */
export function withoutGameNames(text: string): string {
  return text.replace(MODDERS, '').trim();
}

/** The game names in `text` ("Building_FreeUnits"), for a tooltip while they are hidden. */
export function gameNamesIn(text: string): string[] {
  return [...text.matchAll(/\(Modders: ([^)]*)\)/g)].map((m) => m[1]!);
}

/** Forget the cached value (tests start each case from storage). */
export function resetGameNamesForTests(): void {
  current = null;
}
