/**
 * "Copy the AI bonuses of": a game difficulty's AI bonuses (as this mod leaves
 * it) as a difficulty's changes over what it is based on, and its AI
 * technologies as HandicapInfo_AIFreeTechs rows. Used by the difficulty editor
 * (src/renderer/src/editors/cloned/handicap.tsx).
 */

import type { ChildRow, ChildRowsEdit } from '../types';
import type { ItemView } from '../itemView';
import { HANDICAP_AI_COLUMNS } from './tableFields/handicaps';

export const AI_TECHS_TABLE = 'HandicapInfo_AIFreeTechs';

export function aiBonusesOf(
  /** The difficulty copied. */
  from: Pick<ItemView, 'get' | 'rows'>,
  /** The one it is based on, or none. */
  base: Pick<ItemView, 'get'> | undefined,
  /** The technologies it starts with (its view's kept rows). */
  kept: readonly ChildRow[],
  changes: Readonly<Record<string, string | number | boolean | null>>
): { columns: Record<string, string | number | boolean | null>; aiTechs: ChildRowsEdit | undefined } {
  const next = { ...changes };
  for (const c of HANDICAP_AI_COLUMNS) {
    delete next[c];
    const v = from.get(c);
    if (v !== undefined && v !== null && v !== base?.get(c)) next[c] = v as string | number | boolean;
  }
  const had = kept.map((r) => String(r.TechType));
  const get = from.rows(AI_TECHS_TABLE).map((r) => String(r.TechType));
  const gone = had.filter((t) => !get.includes(t));
  const added = get.filter((t) => !had.includes(t));
  const aiTechs =
    gone.length + added.length === 0
      ? undefined
      : { ...(gone.length ? { removed: gone.map((TechType) => ({ TechType })) } : {}), ...(added.length ? { added: added.map((TechType) => ({ TechType })) } : {}) };
  return { columns: next, aiTechs };
}
