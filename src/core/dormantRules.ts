/**
 * Dormant global rules: the game reads them, but no row of the game as shipped lets them change
 * anything, and a row a mod can add wakes them (RuleWords.dormantUntil in schema/defineWords.ts). A culture bomb's
 * cooldown does nothing until some unit has its own culture bomb; once a unit of this mod has one, it matters.
 *
 * Whether the mod has such a row is read from its items as they end (itemView.ts): a new item, or a change to a game
 * row, whose own column is above 0 or whose list holds a row. A list of an ability (a trait) counts only for an
 * ability some leader holds as the mod leaves the leaders (`heldBy: 'leader'`). Browser-safe, no React.
 */

import type { ModProject } from './types';
import { gameRowView, itemView, viewContext, viewOfType, type ItemViewContext } from './itemView';
import { RULE_WORDS, type DormantUntil } from './schema/defineWords';
import { BASE_CHILD } from './schema/baseRows.generated';
import { normalizeTypePrefix } from './ids';

/** The row that wakes a rule, or undefined for a rule that is not dormant. */
export function ruleDormancy(name: string): DormantUntil | undefined {
  return RULE_WORDS[name]?.dormantUntil;
}

/** One view context per project, shared by every box and check that asks (the views are memoised in it). */
const contexts = new WeakMap<ModProject, ItemViewContext>();
function contextOf(project: ModProject): ItemViewContext {
  let ctx = contexts.get(project);
  if (!ctx) contexts.set(project, (ctx = viewContext(project, normalizeTypePrefix(project.properties.typePrefix))));
  return ctx;
}

/** The abilities (traits) leaders hold as this mod leaves them: the game's leaders after its changes, and its own. */
function heldTraits(project: ModProject, ctx: ItemViewContext): Set<string> {
  const traits = new Set<string>();
  const add = (rows: readonly Record<string, unknown>[]) => {
    for (const row of rows) if (typeof row.TraitType === 'string') traits.add(row.TraitType);
  };
  for (const leader of Object.keys(BASE_CHILD.Leader_Traits?.rows ?? {})) add(gameRowView('leader', leader, ctx).rows('Leader_Traits'));
  for (const c of project.components) {
    if (c.area === 'leader' || c.area === 'civilization') add(itemView(c, ctx).rows('Leader_Traits'));
  }
  return traits;
}

/** Whether an item of the mod has the row that wakes the rule; undefined for a rule that is not dormant. */
export function dormantRuleAwake(name: string, project: ModProject | undefined, ctx?: ItemViewContext): boolean | undefined {
  const until = ruleDormancy(name);
  if (!until) return undefined;
  if (!project) return false;
  const views = ctx ?? contextOf(project);
  if (until.heldBy === 'leader') {
    // A new civilization's own ability is its leader's.
    for (const c of project.components) {
      if (c.area === 'civilization' && itemView(c, views).rows(until.table).length > 0) return true;
    }
    // A game ability counts only when a leader holds it: a change to an ability no leader has wakes nothing.
    for (const trait of heldTraits(project, views)) {
      if ((viewOfType('Traits', trait, views)?.rows(until.table).length ?? 0) > 0) return true;
    }
    return false;
  }
  for (const component of project.components) {
    if (component.area === 'defines') continue;
    const view = itemView(component, views);
    if (until.column) {
      if (view.table === until.table && Number(view.get(until.column) ?? 0) > 0) return true;
    } else if (until.of ? view.ownType === until.of.type && view.rows(until.table).some((r) => Object.entries(until.of!.row).every(([col, v]) => r[col] === v)) : view.rows(until.table).length > 0) {
      return true;
    }
  }
  return false;
}

/** Whether a value of a dormant rule waits for the row: any value, or only one above 0 (`dormantFor: 'positive'`). */
export function dormantValue(name: string, value: unknown): boolean {
  const until = ruleDormancy(name);
  if (!until) return false;
  return until.dormantFor !== 'positive' || Number(value) > 0;
}

/**
 * The soft note a dormant rule's box adds while the mod has no row that wakes it, after its hint's "It matters only
 * once …" (ruleTopics.ts ruleHint); undefined otherwise.
 */
export function dormantRuleNote(name: string, project: ModProject | undefined, ctx?: ItemViewContext): string | undefined {
  const until = ruleDormancy(name);
  if (!until || dormantRuleAwake(name, project, ctx)) return undefined;
  return 'Your mod has none yet.';
}
