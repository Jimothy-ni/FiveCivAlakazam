/**
 * Technology-tree checks that need the whole project: prerequisite loops. (Where a
 * technology sits on the tree is the item rule technology.place, otherSettingsRules.ts.)
 *
 * Loops are found on the tree as the game will hold it: the game's own
 * prerequisites (Technology_PrereqTechs), less the rows a change to the game
 * removes and plus the rows it adds, plus this mod's technologies with their
 * Requires and their "Leads to" (a game technology that now also needs them).
 * It runs whether or not the mod adds a technology, since a change to the game
 * alone can close a loop.
 */

import { quotedName } from '../format';
import type { ModProject, TechnologyComponent, TweakComponent, ValidationIssue } from '../types';
import { componentTypeName } from '../ids';
import { TECHNOLOGIES } from '../schema/civ5data';
import { techPrereqs } from '../schema/childTables/technologies';
import { isNew, isTweak } from '../types';

const TECH_LABEL = new Map(TECHNOLOGIES.map((t) => [t.type, t.label]));
const BASE_TECH = new Map(TECHNOLOGIES.map((t) => [t.type, t]));

/** Who wrote a prerequisite row: nobody (the game's own), or a component of this mod and how. */
type EdgeSource =
  | { how: 'requires'; tech: TechnologyComponent }
  | { how: 'leadsTo'; tech: TechnologyComponent }
  | { how: 'tweak'; tweak: TweakComponent };
interface Edge {
  pre: string;
  source?: EdgeSource;
}

const TABLE = 'Technology_PrereqTechs';

export function validateTechGraph(project: ModProject, prefix: string, issues: ValidationIssue[]): void {
  const techs = project.components.filter((c): c is TechnologyComponent => isNew(c, 'technology'));
  const tweaks = project.components.filter((c): c is TweakComponent => isTweak(c) && c.area === 'technology' && !!c.lists?.[TABLE]);
  const byType = new Map<string, TechnologyComponent>();
  for (const t of techs) {
    const type = componentTypeName('technology', t, prefix);
    if (!byType.has(type)) byType.set(type, t);
  }
  const typeOf = (t: TechnologyComponent) => componentTypeName('technology', t, prefix);
  const label = (type: string) => {
    const own = byType.get(type);
    return own ? quotedName(own.name) : (TECH_LABEL.get(type) ?? type);
  };

  // The tree as the game will hold it.
  const needs = new Map<string, Edge[]>();
  const add = (tech: string, edge: Edge) => {
    const list = needs.get(tech) ?? needs.set(tech, []).get(tech)!;
    if (!list.some((e) => e.pre === edge.pre)) list.push(edge);
  };
  for (const t of TECHNOLOGIES) for (const pre of t.prereqs) add(t.type, { pre });
  for (const tw of tweaks) {
    for (const key of tw.lists?.[TABLE]?.removed ?? []) {
      const list = needs.get(tw.row.existing);
      if (list) needs.set(tw.row.existing, list.filter((e) => e.source || e.pre !== String(key.PrereqTech ?? '')));
    }
  }
  for (const tw of tweaks) {
    for (const row of tw.lists?.[TABLE]?.added ?? []) {
      const pre = String(row.PrereqTech ?? '');
      if (pre) add(tw.row.existing, { pre, source: { how: 'tweak', tweak: tw } });
    }
  }
  for (const t of techs) {
    const type = typeOf(t);
    for (const pre of techPrereqs(t)) add(type, { pre, source: { how: 'requires', tech: t } });
    // "Leads to" a game technology that is also in Requires is refused on its own (validateTechnology).
    for (const next of t.ext.leadsTo ?? []) if (BASE_TECH.has(next) && !techPrereqs(t).includes(next)) add(next, { pre: type, source: { how: 'leadsTo', tech: t } });
  }

  /** The shortest chain from `from` to `to` through what each technology needs ([from, …, to]), if any. */
  const chain = (from: string, to: string): string[] | undefined => {
    const parent = new Map<string, string>([[from, '']]);
    const queue = [from];
    while (queue.length > 0) {
      const at = queue.shift()!;
      if (at === to) {
        const path: string[] = [];
        for (let x: string | undefined = to; x; x = parent.get(x) || undefined) path.unshift(x);
        return path;
      }
      for (const e of needs.get(at) ?? []) {
        if (parent.has(e.pre)) continue;
        parent.set(e.pre, at);
        queue.push(e.pre);
      }
    }
    return undefined;
  };

  // Prerequisite loops: a technology that needs itself, directly or through
  // others, can never be researched, and neither can anything after it. Each
  // loop is reported once, on the row this mod added that closes it: a "Leads
  // to" first, then a change to the game, then a Requires; the message names
  // that stray prerequisite first.
  const order = { leadsTo: 0, tweak: 1, requires: 2 } as const;
  const modEdges = [...needs.entries()]
    .flatMap(([tech, list]) => list.filter((e) => e.source).map((e) => ({ tech, pre: e.pre, source: e.source! })))
    .sort((a, b) => order[a.source.how] - order[b.source.how]);
  const reported = new Set<string>();
  for (const { tech, pre, source } of modEdges) {
    const path = pre === tech ? [tech] : chain(pre, tech);
    if (!path) continue;
    const key = [...new Set([tech, ...path])].sort().join('|');
    if (reported.has(key)) continue;
    reported.add(key);
    const words = path.map(label).join(' needs ');
    if (source.how === 'requires') {
      const t = source.tech;
      issues.push({
        severity: 'error',
        componentId: t.id,
        field: 'Technology_PrereqTechs',
        message:
          pre === tech
            ? `${quotedName(t.name)}: it requires itself, so it can never be researched. Remove it from Requires.`
            : `${quotedName(t.name)}: ${label(pre)} in Requires closes a loop: ${label(pre)} already needs ${quotedName(t.name)} first (${words}), so none of them can ever be researched. Remove ${label(pre)} from Requires.`,
      });
    } else if (source.how === 'leadsTo') {
      // The row is "<tech> needs this one"; the stray is <tech>, in "Leads to".
      const t = source.tech;
      issues.push({
        severity: 'error',
        componentId: t.id,
        field: 'ext.leadsTo',
        message: `${quotedName(t.name)}: ${label(tech)} in “Leads to” closes a loop: it already needs ${label(tech)} first (${words}), so neither can ever be researched. Remove ${label(tech)} from “Leads to”.`,
      });
    } else {
      const tw = source.tweak;
      issues.push({
        severity: 'error',
        componentId: tw.id,
        field: TABLE,
        message:
          pre === tech
            ? `${quotedName(tw.name)}: ${label(tech)} is made to require itself, so it can never be researched. Remove that entry from Requires.`
            : `${quotedName(tw.name)}: ${label(pre)}, added to what ${label(tech)} requires, closes a loop: ${label(pre)} already needs ${label(tech)} first (${words}), so neither can ever be researched. Remove ${label(pre)} from Requires.`,
      });
    }
  }
  // Where each technology sits on the tree is one rule for new and changed technologies alike (otherSettingsRules.ts
  // technology.place).
}
