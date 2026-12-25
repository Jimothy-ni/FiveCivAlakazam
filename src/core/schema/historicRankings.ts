/**
 * The end-of-game ranking (HistoricRankings): the 21 historic leaders a player is compared with
 * when a game ends, and the score each needs. Read only by the Ranking screen (UI/InGame/Popups/Ranking.lua 14-60,
 * docs/reference/game-code/encyclopedia-and-screens.md Part 5): it walks the rows in table order and the first whose score the
 * player has reached is the player's rank. The last needs 0, so a new row (it would come after it) is never anyone's
 * rank: 5CAM changes the 21 and adds none. The rows have no Type: each is known by its name's text key
 * (`HistoricLeader`), the key a change is written against. Pure data and functions, browser-safe.
 */

import type { ModProject, TweakComponent } from '../types';
import { isTweak } from '../types';
import { BASE_MAIN } from './baseRows.generated';
import { baseRow } from './baseRows';

const RANKINGS_TABLE = 'HistoricRankings';

/** The 21 ranks, highest first (the order the screen walks them): each by its name's text key. */
export const RANKS: readonly string[] = Object.keys(BASE_MAIN[RANKINGS_TABLE]?.rows ?? {});

/**
 * A rank in words, by its place: "Rank 1 (2,500 points)", with the score it ends with after this mod's changes when
 * the project is given. The game's names are its own text, which 5CAM does not ship.
 */
export function rankLabel(key: string, project?: ModProject): string {
  const at = RANKS.indexOf(key);
  const score = project ? (scoresAsTheyEnd(project).find((s) => s.key === key)?.score ?? 0) : Number(baseRow(RANKINGS_TABLE, key)?.LeaderScore ?? 0);
  return `Rank ${at + 1} (${score.toLocaleString('en-GB')} points)`;
}

/** The text key of a rank's quote: its name's key with _QUOTE, as every game row has it (checked by the tests). */
export const quoteKey = (key: string): string => `${key}_QUOTE`;

/** This mod's changes to the ranks, in project order. */
function rankChanges(project: ModProject | undefined): TweakComponent[] {
  return (project?.components ?? []).filter((c): c is TweakComponent => isTweak(c) && c.area === 'historicRanking');
}

/** Each rank's score after this mod's changes (the last change that sets it wins), highest rank first. */
function scoresAsTheyEnd(project: ModProject | undefined, also?: TweakComponent): { key: string; score: number; by?: TweakComponent | undefined }[] {
  const changes = rankChanges(project);
  if (also && !changes.includes(also)) changes.push(also);
  return RANKS.map((key) => {
    let out: { key: string; score: number; by?: TweakComponent } = { key, score: Number(baseRow(RANKINGS_TABLE, key)?.LeaderScore ?? 0) };
    for (const t of changes) {
      const v = t.row.existing === key ? t.columns.LeaderScore : undefined;
      if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) out = { key, score: Number(v), by: t };
    }
    return out;
  });
}

/** One problem of {@link rankingChecks}. */
interface RankingCheck {
  severity: 'error' | 'warning';
  message: string;
  field: string;
}

/**
 * The traps of a change to a rank's score: the screen gives the first rank whose score the player has reached, so a
 * rank needing more than one above it is never given, and with no rank at 0 a player below the lowest gets none.
 */
export function rankingChecks(project: ModProject | undefined, change: TweakComponent): RankingCheck[] {
  const out: RankingCheck[] = [];
  if (!('LeaderScore' in change.columns)) return out;
  const scores = scoresAsTheyEnd(project, change);
  const at = scores.findIndex((s) => s.key === change.row.existing);
  if (at < 0) return out;
  const own = scores[at]!;
  // Never given: a rank above it needs as little or less (it is reached first). Said of this rank, and of the ranks
  // below that this change now hides.
  const above = scores.slice(0, at).findIndex((s) => s.score <= own.score);
  if (above >= 0) {
    out.push({
      severity: 'warning',
      message: `this rank now needs ${own.score} points, but ${rankLabelAt(above, scores)} above it needs only ${scores[above]!.score}: the ranking gives the first rank a player has reached, from the top, so this one is never given. Keep each rank below the one above it.`,
      field: 'LeaderScore',
    });
  }
  const hidden = scores.slice(at + 1).map((s, i) => ({ s, i: at + 1 + i })).filter(({ s }) => s.score >= own.score);
  if (hidden.length > 0) {
    out.push({
      severity: 'warning',
      message: `this rank now needs only ${own.score} points, no more than ${hidden.map(({ i }) => rankLabelAt(i, scores)).join(', ')} below it, which ${hidden.length === 1 ? 'is' : 'are'} then never given. Keep each rank above the ones below it.`,
      field: 'LeaderScore',
    });
  }
  const lowest = Math.min(...scores.map((s) => s.score));
  if (lowest > 0 && own.score === lowest) {
    out.push({
      severity: 'warning',
      message: `no rank needs 0 points any more, so a player who ends with fewer than ${lowest} gets no rank at all on the ranking screen. The game’s last rank needs 0.`,
      field: 'LeaderScore',
    });
  }
  return out;
}

/** A rank by its place, with the score it ends with ("rank 3 (2,000 points)"). */
function rankLabelAt(i: number, scores: readonly { score: number }[]): string {
  return `rank ${i + 1} (${scores[i]!.score.toLocaleString('en-GB')} points)`;
}
