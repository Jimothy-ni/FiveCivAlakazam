/**
 * A game speed's calendar: GameSpeed_Turns rows in order, each "this many turns of
 * this many months", read as a total number of turns and the years the game runs, from the game's start year
 * (Defines.START_YEAR, as this mod's rules leave it). Used by the game speed editor, validation and the preview.
 *
 * How the game reads it (CvGameCoreDLL_Expansion2):
 * - The steps are read in the order the rows are written (CvInfos.cpp 3523-3543: `select * … where GameSpeedType`, no
 *   ORDER BY; the game's own Lua reads them `ORDER BY rowid`, GameCalendarUtilities.lua 42). A step's months may repeat.
 * - The sum of the steps' turns is the length the game expects (CvGame.cpp 284-316). With a time victory the game ends
 *   then (318-353); a game started in a later era starts at that era's share of it (289-298). It is also what "how far
 *   into the game" is measured against: unit upkeep growth (CvTreasury.cpp 564, 628), city-state bullying gold and
 *   gift influence (CvMinorCivAI.cpp 7788, 8779), the computer's technology wishes (CvTechClasses.cpp 1521) and Great
 *   Person timing (CvPlayerAI.cpp 418, 1046-1114), and a winner's final score (CvPlayer.cpp 4910).
 * - The date of turn T adds each step's months per turn for its turns up to T; turn 0 is the start year. Past the last
 *   step every turn adds the last step's months (CvGameCoreUtils.cpp 895-941). The year is the months divided by 12,
 *   any part year dropped (889-892); year 0 is shown as 1 AD (CvGameTextMgr.cpp 47-56). The year also drives the
 *   Maya's Long Count (CvTraitClasses.cpp 2389).
 * A calendar of its own is game test G481.
 */

import { lengthWords } from './childTables/gameSpeeds';
import type { ChildRow, ModComponent, ModProject } from '../types';
import { isTweak } from '../types';
import { DB_DEFINES } from './civ5db.generated';
import { PLACED_LISTS } from './baseRows';
import { childTableSpec, componentSourceType, editedRows, inOrder, keptBaseRowsOf } from './childTables';
import { GAME_INT_MAX, GAME_INT_MIN } from './tableFields/types';
export { TOTAL_TURNS_WORDS } from './childTables/gameSpeeds';

/** One step of the calendar. */
export interface CalendarStep {
  months: number;
  turns: number;
  /**
   * The step's other columns, kept with it through every edit: settings another mod adds to its rows
   * (otherModItems.ts). A step added in the editor has none; both parts of a split step keep the step's.
   */
  extra?: Readonly<Record<string, string | number>> | undefined;
}

const TURNS = 'GameSpeed_Turns';

/** The year every base game starts in (-4000: 4000 BC). */
const START_YEAR = Number(DB_DEFINES.find((d) => d.name === 'START_YEAR')?.value ?? -4000);

/** The year a game with this mod starts in: the game's START_YEAR as this mod's changes to the game's rules leave it. */
export function startYearOf(project: ModProject | undefined): number {
  const set = (project?.components ?? [])
    .filter((c) => isTweak(c) && c.area === 'defines')
    .map((c) => c.columns.START_YEAR)
    .filter((v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)));
  return set.length ? Math.trunc(Number(set.at(-1))) : START_YEAR;
}

/** Months in the game's year (the Months table has 12 rows). */
const MONTHS_A_YEAR = 12;

/** "4000 BC", "2050 AD"; year 0 is "1 AD", as the game shows it. */
export function yearWords(year: number): string {
  return year < 0 ? `${-year} BC` : `${Math.max(1, year)} AD`;
}

/** The columns a step is made of: its place, its months and turns, and the speed it belongs to. */
const OWN_COLUMNS = new Set([PLACED_LISTS[TURNS]!, 'MonthIncrement', 'TurnsPerIncrement', 'GameSpeedType']);

/** Calendar rows as steps, each with its other columns (`extra`). */
export function stepsOf(rows: readonly Readonly<Record<string, string | number | null>>[]): CalendarStep[] {
  return rows.map((r) => {
    const extra = Object.fromEntries(Object.entries(r).filter((e): e is [string, string | number] => !OWN_COLUMNS.has(e[0]) && e[1] !== undefined && e[1] !== null));
    return { months: Number(r.MonthIncrement ?? 0), turns: Number(r.TurnsPerIncrement ?? 0), ...(Object.keys(extra).length ? { extra } : {}) };
  });
}

/** Steps as calendar rows, numbered by their place (the list's key), each with its other columns. */
export function rowsOf(steps: readonly CalendarStep[]): ChildRow[] {
  const place = PLACED_LISTS[TURNS]!;
  return steps.map((s, i) => ({ [place]: i + 1, MonthIncrement: s.months, TurnsPerIncrement: s.turns, ...(s.extra ?? {}) }));
}

/** Whether two calendars are the same steps: months, turns and other columns. */
export function sameSteps(a: readonly CalendarStep[], b: readonly CalendarStep[]): boolean {
  const extra = (s: CalendarStep) => JSON.stringify(Object.entries(s.extra ?? {}).sort(([x], [y]) => (x < y ? -1 : 1)));
  return a.length === b.length && a.every((s, i) => s.months === b[i]!.months && s.turns === b[i]!.turns && extra(s) === extra(b[i]!));
}

/** The rows a list edit leaves, from the rows it starts with, in place order (as the generator writes a placed list). */
function calendarAfter(start: readonly ChildRow[], edit: { added?: ChildRow[] | undefined; removed?: ChildRow[] | undefined } | undefined): ChildRow[] {
  const spec = childTableSpec(TURNS)!;
  return inOrder(spec, editedRows(spec, start, edit ?? {}), undefined);
}

/**
 * An item's calendar as the database will hold it: the rows the generator keeps for it (childTables `keptBaseRowsOf`,
 * the one source: a new speed's base as this mod's changes to it leave it, or this mod's own speed as it ends; for a
 * change, the game's speed as this mod's earlier changes leave it), then its own edit.
 */
export function itemCalendar(c: ModComponent, project: ModProject | undefined, prefix: string): { start: ChildRow[]; steps: CalendarStep[] } {
  const spec = childTableSpec(TURNS)!;
  const base = isTweak(c) ? c.row.existing : componentSourceType(c);
  const start = keptBaseRowsOf(spec, base, { component: c, project, prefix });
  return { start, steps: stepsOf(calendarAfter(start, c.lists?.[TURNS])) };
}

/** The year at the end of `months` months from the start (the game's division, any part year dropped). */
function yearAfter(months: number, startYear: number): number {
  return Math.trunc((startYear * MONTHS_A_YEAR + months) / MONTHS_A_YEAR);
}

/**
 * One step's place in time: the game turns it covers (`firstTurn` to `lastTurn`; turn 0 is the start, before any
 * step) and the year of its first and last turn. A step of no turns has none (`firstTurn` > `lastTurn`).
 */
interface CalendarSpan extends CalendarStep {
  firstTurn: number;
  lastTurn: number;
  firstYear: number;
  lastYear: number;
}

/** Each step's turns and years, in order. */
export function calendarSpans(steps: readonly CalendarStep[], startYear = START_YEAR): CalendarSpan[] {
  let turn = 0;
  let months = 0;
  return steps.map((s) => {
    const span = { ...s, firstTurn: turn + 1, lastTurn: turn + s.turns, firstYear: yearAfter(months + s.months, startYear), lastYear: yearAfter(months + s.turns * s.months, startYear) };
    turn += s.turns;
    months += s.turns * s.months;
    return span;
  });
}

/** Total turns and the years the calendar covers. */
export function calendar(steps: readonly CalendarStep[], startYear = START_YEAR): { turns: number; endYear: number; words: string } {
  const turns = steps.reduce((n, s) => n + s.turns, 0);
  const months = steps.reduce((n, s) => n + s.turns * s.months, 0);
  const endYear = yearAfter(months, startYear);
  return { turns, endYear, words: `${turns} turns, ${yearWords(startYear)} to ${yearWords(endYear)}` };
}


/**
 * Why the game cannot count a calendar's dates, or undefined. The game reads each step's months and turns
 * as whole numbers (CvGameCoreDLL_Expansion2/CvInfos.cpp, CvGameSpeedInfo::CacheResults: `GetInt`), sums the turns
 * (CvGame.cpp, CvGame::init) and counts a turn's date in months from the start year, adding each step's
 * months times its turns in a whole number (CvGameCoreUtils.cpp, getTurnMonthForGame): each of these must stay within
 * {@link GAME_INT_MAX}, or the number wraps round. What the game then shows is not yet seen in a game.
 */
export function calendarRangeProblem(steps: readonly CalendarStep[], startYear = START_YEAR): string | undefined {
  const most = GAME_INT_MAX.toLocaleString('en-US');
  const fix = 'Make the months per turn or the turns smaller.';
  let months = startYear * MONTHS_A_YEAR;
  let turns = 0;
  for (const [i, s] of steps.entries()) {
    const step = `step ${i + 1}`;
    if (s.months > GAME_INT_MAX || s.turns > GAME_INT_MAX) {
      return `its calendar’s ${step} has ${s.months > GAME_INT_MAX ? `${s.months} months per turn` : `${s.turns} turns`}, more than the game can keep in a whole number (${most} at most). ${fix}`;
    }
    const product = s.months * s.turns;
    if (product > GAME_INT_MAX) {
      return `its calendar’s ${step} is ${s.turns} turns of ${s.months} months, ${product} months in all, more than the game can count in a whole number (${most} at most), so the dates of its turns would come out wrong. ${fix}`;
    }
    months += product;
    turns += s.turns;
    if (months > GAME_INT_MAX || months < GAME_INT_MIN) {
      return `its calendar reaches ${months} months from year 0 by the end of ${step}, more than the game can count in a whole number (${most} at most), so the dates from there on would come out wrong. ${fix}`;
    }
    if (turns > GAME_INT_MAX) return `its calendar has ${turns} turns in all by ${step}, more than the game can count (${most} at most). ${fix}`;
  }
  return undefined;
}

/** "1 turn is 40 years", "1 turn is 6 months". */
export function stepWords(months: number): string {
  return `1 turn is ${lengthWords(months)}`;
}

/**
 * Turns shared out in proportion to exactly `total`, each step that has turns keeping at least 1: each
 * step's exact share rounded down, at least 1; then the turns left go one by one to the steps furthest below their
 * share, and turns over (where a step was raised to 1) come back from those furthest above theirs. A total the steps
 * already have gives each its own turns. A step of no turns keeps none. Undefined when `total` is less than the steps
 * that have turns.
 */
function shareTurns(steps: readonly CalendarStep[], total: number): number[] | undefined {
  const live = steps.map((s, i) => ({ i, t: s.turns })).filter((x) => x.t > 0);
  const now = live.reduce((n, x) => n + x.t, 0);
  if (now === 0 || total < live.length) return undefined;
  const shares = live.map((x) => ({ i: x.i, exact: (x.t * total) / now, n: Math.max(1, Math.floor((x.t * total) / now)) }));
  let left = total - shares.reduce((n, x) => n + x.n, 0);
  // Ties go to the earlier step.
  const pick = (better: (a: (typeof shares)[number], b: (typeof shares)[number]) => boolean, can: (x: (typeof shares)[number]) => boolean) =>
    shares.reduce<(typeof shares)[number] | undefined>((best, x) => (can(x) && (!best || better(x, best)) ? x : best), undefined)!;
  while (left > 0) {
    pick((a, b) => a.exact - a.n > b.exact - b.n, () => true).n += 1;
    left -= 1;
  }
  while (left < 0) {
    pick((a, b) => a.exact - a.n < b.exact - b.n, (x) => x.n > 1).n -= 1;
    left += 1;
  }
  const out = steps.map(() => 0);
  for (const x of shares) out[x.i] = x.n;
  return out;
}

/**
 * The steps stretched (or shrunk) to exactly `total` turns, each in proportion (a step of no turns stays at none).
 * - `keep: 'months'`: each step keeps its months per turn, so each covers more (or fewer) years and the end year moves.
 * - `keep: 'years'`: each step's months per turn change so the calendar reaches each step's old end month as near as
 *   whole months allow (carrying what one step misses to the next, and leaving every later turn at least a month); the
 *   last step is split in two (a few turns one month longer) so the end month is exact. Only when the calendar has
 *   fewer months than turns (a turn cannot be shorter than a month) does the end move: `drift` says by how many months.
 * Undefined when `total` is less than the steps that have turns.
 */
export function stretchSteps(steps: readonly CalendarStep[], total: number, keep: 'months' | 'years'): { steps: CalendarStep[]; drift: number } | undefined {
  const turns = shareTurns(steps, total);
  if (!turns) return undefined;
  // The total it has: the calendar as it is (keeping years could otherwise move a part month between steps).
  if (turns.every((t, i) => t === steps[i]!.turns)) return { steps: steps.map((s) => ({ ...s })), drift: 0 };
  if (keep === 'months') return { steps: steps.map((s, i) => ({ ...s, turns: turns[i]! })), drift: 0 };
  const out: CalendarStep[] = [];
  const lastLive = turns.reduce((at, t, i) => (t > 0 ? i : at), -1);
  const all = steps.reduce((n, s) => n + s.months * s.turns, 0);
  let target = 0;
  let done = 0;
  steps.forEach((s, i) => {
    const t = turns[i]!;
    target += s.months * s.turns;
    if (t === 0) {
      out.push({ ...s, turns: 0 });
      return;
    }
    const left = target - done;
    if (i !== lastLive || left < t) {
      // As near this step's old end as whole months allow, leaving every later turn at least a month.
      const later = turns.slice(i + 1).reduce((n, x) => n + x, 0);
      const most = Math.floor((all - done - later) / t);
      const months = Math.max(1, Math.min(most, Math.round(left / t)));
      out.push({ ...s, months, turns: t });
      done += months * t;
      return;
    }
    // The last step: k turns of m + 1 months, then the rest of m, reach the end month exactly.
    const m = Math.floor(left / t);
    const k = left - m * t;
    // Both parts keep the step's other columns (another mod's settings on it).
    if (k > 0) out.push({ ...s, months: m + 1, turns: k });
    out.push({ ...s, months: m, turns: t - k });
    done += left;
  });
  return { steps: out, drift: done - all };
}

/** The calendar in words for the preview: its length and years, each step's turns and years, and what follows it. */
export function calendarWords(steps: readonly CalendarStep[], startYear = START_YEAR): string {
  const cal = calendar(steps, startYear);
  const spans = calendarSpans(steps, startYear);
  const each = spans.map((s, i) =>
    s.turns > 0
      ? `step ${i + 1}, turns ${s.firstTurn} to ${s.lastTurn} where ${stepWords(s.months).toLowerCase()} (${yearWords(s.firstYear)} to ${yearWords(s.lastYear)})`
      : `step ${i + 1}, no turns`
  );
  const last = steps.at(-1);
  return `Game length: about ${cal.words}, starting on turn 0${each.length ? `: ${each.join('; ')}` : ''}.${last ? ` Played on past turn ${cal.turns}, ${stepWords(last.months).toLowerCase()}.` : ''}`;
}

/** Whether an item edits its calendar (adds or removes steps). */
export function editsCalendar(c: ModComponent): boolean {
  const edit = c.lists?.[TURNS];
  return (edit?.added?.length ?? 0) + (edit?.removed?.length ?? 0) > 0;
}

/** A preview line about the calendar's rows one by one (generate/childRows.ts names a list by its label first). */
export function isCalendarLine(line: string): boolean {
  const label = childTableSpec(TURNS)!.label;
  return line.startsWith(`${label}:`) || line.startsWith(`${label},`);
}
