/** Technology validation. */

import { quotedName } from '../format';
import type { TechnologyComponent } from '../types';
import { componentChecks, type V } from './shared';
import { componentTypeName } from '../ids';
import { TECHNOLOGIES } from '../schema/civ5data';
import { techLabel } from '../schema/tableFields/technologies';
import { techPrereqs } from '../schema/childTables/technologies';
import { techEra } from '../ownColumns';
import { isNew } from '../types';
import { fieldLabel } from '../schema/fieldLabels';
import { TAB_NAMES } from '../vocabulary';

const BASE_TECH = new Map(TECHNOLOGIES.map((t) => [t.type, t]));

export function validateTechnology(v: V, c: TechnologyComponent): void {
  const { err, warn, todo, checkAsset, checkColumns } = componentChecks(v, c);
  // Its cost, era, square and every other box: columns of its fresh row (the era one the game or this mod has).
  if (!techEra(c)) err(`pick an era for the technology.`, 'Era');
  if (!c.assets.icon) todo(`it has no icon, so a plain stand-in shows in the tech tree. Import one under “${fieldLabel('technology', 'assets.icon')?.label ?? 'Icon'}”, on the ${TAB_NAMES.text} tab.`, 'assets.icon');
  // What it requires is a list (format 8), checked as every list is (./childRows.ts); its loops with the whole tree (./graph.ts).
  validateLeadsTo(v, c, err, warn);
  checkColumns(c.columns, 'Technologies', true);
  checkAsset(c.assets.icon, 'technology icon', 'assets.icon');
}

/**
 * "Leads to": each entry is a game technology that will now also need this one.
 * Loops through it and its column are checked with the whole tree, in
 * ./graph.ts.
 */
function validateLeadsTo(v: V, c: TechnologyComponent, err: (m: string, f?: string) => void, warn: (m: string, f?: string) => void): void {
  const leadsTo = c.ext.leadsTo ?? [];
  if (leadsTo.length === 0) return;
  const techs = (v.project?.components ?? []).filter((x): x is TechnologyComponent => isNew(x, 'technology'));
  const own = new Map(techs.map((t) => [componentTypeName('technology', t, v.prefix), t]));
  const name = (type: string) => (own.has(type) ? quotedName(own.get(type)!.name) : techLabel(type));

  const seen = new Set<string>();
  for (const next of leadsTo) {
    if (seen.has(next)) {
      warn(`${name(next)} is in “Leads to” twice. Remove one.`, 'ext.leadsTo');
      continue;
    }
    seen.add(next);
    const base = BASE_TECH.get(next);
    if (!base) {
      err(
        own.has(next)
          ? `${name(next)} is one of this mod’s technologies: open it and add this one to what it requires instead.`
          : `“Leads to” has a technology the game does not have (Modders: ${next}). Remove it.`,
        'ext.leadsTo'
      );
      continue;
    }
    if (techPrereqs(c).includes(next)) {
      err(`${base.label} is both required by it and in “Leads to”, so neither can ever be researched. Remove it from one list.`, 'ext.leadsTo');
    }
  }
}
