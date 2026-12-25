/**
 * What "What this mod does" says about a new unit type and a new ancient ruin reward
 * (docs/reference/game-code/ruins-victories-congress.md Parts A and B): what the item is in the game beyond its settings,
 * from the lists it ends with (its promotions, its difficulty levels), so the preview says what validation checks.
 */

import type { ModComponent, ModProject, NewComponent } from '../types';
import { isNew, isTweak, textOf } from '../types';
import { componentTypeName } from '../ids';
import { itemView } from '../itemView';
import { childTableSpec, choiceLabel, rowsAfterList } from './childTables';
import { NO_PROMOTION_WORDS } from './childTables/unitCombats';
import { NO_DIFFICULTY_WORDS } from './childTables/goodyHuts';
import { tweakRowName } from './tweaks';
import { quotedName } from '../format';

/** The rows a new item ends with in one of its lists (its base's, as copied, less and plus its edits). */
function endRows(project: ModProject | undefined, c: NewComponent, table: string, prefix: string) {
  const spec = childTableSpec(table);
  if (!spec || !('new' in c.row)) return [];
  return rowsAfterList(spec, c.row.new ?? undefined, c.lists?.[table] ?? {}, { component: c, project, prefix });
}

/** A new unit type's lines: how many promotions its units can take, and that nothing aimed at its base reaches it. */
export function unitCombatDoesWords(project: ModProject | undefined, c: NewComponent, prefix: string, baseName: string): string[] {
  // Every promotion its units can take in the game: its own list, and what this mod's promotions write for it.
  const n = itemView(c, { project, prefix }).rows('UnitCombat_Promotions').length;
  return [
    n > 0 ? `Its units can take ${n} promotion${n === 1 ? '' : 's'} (Promotions it can take).` : `Its units can take no promotion, so ${NO_PROMOTION_WORDS}.`,
    `Nothing aimed at ${baseName} units reaches it unless it names this combat type; give units this type under their “Combat type”.`,
  ];
}

/** A new ancient ruin reward's lines: the difficulty levels whose ruins give it, by their names (this mod's by its name). */
export function goodyHutDoesWords(project: ModProject | undefined, c: NewComponent, prefix: string): string[] {
  const col = childTableSpec('Goody_Handicaps')?.columns.find((x) => x.column === 'HandicapType');
  const ownName = (type: string) => project?.components.find((x) => isNew(x, 'handicap') && componentTypeName('handicap', x, prefix) === type)?.name;
  const types = endRows(project, c, 'Goody_Handicaps', prefix).map((r) => String(r.HandicapType ?? ''));
  // Each level once: on the reward's own list, else by the level's own list of rewards.
  const added = new Set((c.lists?.Goody_Handicaps?.added ?? []).map((r) => String(r.HandicapType ?? '')));
  const others = levelsListingReward(project, componentTypeName('goodyHut', c, prefix), prefix).filter((l) => !added.has(l.type));
  const levels = types.filter((v) => !others.some((l) => l.type === v)).map((v) => choiceLabel(col?.ref, v) ?? ownName(v) ?? v);
  const fromLevels = others.map((l) => quotedName(l.name)).join(', ');
  if (levels.length === 0 && !fromLevels) return [`It is on no difficulty level: ${NO_DIFFICULTY_WORDS}.`];
  return [
    ...(levels.length > 0 ? [`Ruins give it at: ${levels.join(', ')}.`] : []),
    ...(fromLevels ? [`${levels.length > 0 ? 'Also at' : 'Ruins give it at'} ${fromLevels}, whose own ${others.length === 1 ? 'list of ancient ruin rewards has it' : 'lists of ancient ruin rewards have it'}.`] : []),
  ];
}

/** A reward or a level the other side's list names. */
interface Listed {
  type: string;
  name: string;
}
/** One, by its own name: a new item's; for a change, the name it gives the game's row, or the row's. */
function listed(c: ModComponent, prefix: string): Listed {
  if (!isTweak(c)) return { type: componentTypeName(c.area, c, prefix), name: c.name.trim() || 'Unnamed' };
  const renamed = c.area === 'handicap' ? textOf(c, 'Description').trim() : '';
  return { type: c.row.existing, name: renamed || tweakRowName(c.area, c.row.existing) };
}

/**
 * The other side of HandicapInfo_Goodies (src/core/schema/listTables.ts): a difficulty level's rewards and a reward's
 * difficulty levels are the same rows, written by each side's own list. A row one side's list adds is in the game for the
 * other side too, so each side's preview says who else puts it there. Only this mod's items count: the game's rows are
 * each list's own kept rows.
 */
function rewardsListingLevel(project: ModProject | undefined, levelType: string, prefix: string): Listed[] {
  const out: Listed[] = [];
  for (const c of project?.components ?? []) {
    if (isNew(c, 'goodyHut') && endRows(project, c, 'Goody_Handicaps', prefix).some((r) => r.HandicapType === levelType)) out.push(listed(c, prefix));
    if (isTweak(c) && c.area === 'goodyHut' && (c.lists?.Goody_Handicaps?.added ?? []).some((r) => r.HandicapType === levelType)) out.push(listed(c, prefix));
  }
  return out;
}

/** The difficulty levels of this mod (and changes to the game's) whose own reward lists add the reward `rewardType`, by name. */
function levelsListingReward(project: ModProject | undefined, rewardType: string, prefix: string): Listed[] {
  const out: Listed[] = [];
  for (const c of project?.components ?? []) {
    if (isNew(c, 'handicap') && endRows(project, c, 'HandicapInfo_Goodies', prefix).some((r) => r.GoodyType === rewardType)) out.push(listed(c, prefix));
    if (isTweak(c) && c.area === 'handicap' && (c.lists?.HandicapInfo_Goodies?.added ?? []).some((r) => r.GoodyType === rewardType)) out.push(listed(c, prefix));
  }
  return out;
}

/** A new difficulty level's line: this mod's rewards that put themselves on it from their own lists. */
export function handicapDoesWords(project: ModProject | undefined, c: NewComponent, prefix: string): string[] {
  const own = new Set((c.lists?.HandicapInfo_Goodies?.added ?? []).map((r) => String(r.GoodyType ?? '')));
  const rewards = rewardsListingLevel(project, componentTypeName('handicap', c, prefix), prefix).filter((r) => !own.has(r.type)).map((r) => r.name);
  return rewards.length > 0 ? [`Ruins at this level also give ${rewards.map(quotedName).join(', ')}, from ${rewards.length === 1 ? 'that reward’s' : 'those rewards’'} own list of difficulty levels.`] : [];
}
