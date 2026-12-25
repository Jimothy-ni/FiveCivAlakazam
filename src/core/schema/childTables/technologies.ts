/**
 * Technology child tables. A technology is written fresh, not based on another, so
 * these are whole specs: no clone copies them and the CSVs give no generic one.
 * The technology generator writes their added rows with its own row (XML).
 */

import { plural } from '../../format';
import { WORDS } from '../../vocabulary';
import type { CitedValue } from '../tableFields/types';
import { DOMAINS, FLAVORS, PROMOTIONS, TECHS } from '../tableFields/choices';
import type { ChildTableSpecPatch, NeededContext } from './types';
import type { ChildRow, ModComponent } from '../../types';
import { isNew } from '../../types';

/**
 * The technologies a new technology requires: the rows it adds to Technology_PrereqTechs (it is written fresh, so
 * it keeps none).
 */
export function techPrereqs(c: ModComponent): string[] {
  return (c.lists?.Technology_PrereqTechs?.added ?? []).map((r) => String(r.PrereqTech ?? '')).filter(Boolean);
}

/** How many rows of a "needs" list the game reads: a game rule's number, and in no set order. */
export const readsOnly = (rule: string) => ({
  rule,
  why: (n: number, title: string) =>
    n > 0
      ? `the game reads only ${n} of these, and not in a set order, so any more may be ignored. Keep ${n} or fewer, or raise the game rule “${title}”.`
      : `the game reads none of these while the game rule “${title}” is ${n}. Raise it, or remove some entries.`,
});

/**
 * A promotion reaches only the units whose type it lists (UnitPromotions_UnitCombats,
 * or UnitPromotions_CivilianUnitType for a civilian; CvGameCoreUtils.cpp 225-265).
 */
export function promotionReachesNoUnit(row: ChildRow, item: NeededContext): string | undefined {
  const promotion = typeof row.PromotionType === 'string' ? row.PromotionType : '';
  if (!promotion) return undefined;
  // As this mod leaves it: its changes to a game promotion, and the promotions its own unit types list.
  const ends = item.viewOf('UnitPromotions', promotion);
  if (ends && ['UnitPromotions_UnitCombats', 'UnitPromotions_CivilianUnitType'].some((list) => ends.rows(list).length > 0)) return undefined;
  return 'this promotion lists no kind of unit that may take it, so it reaches no unit. Choose another, or give the promotion its combat types.';
}

/** A "one of these" technology that does nothing or locks itself: the item itself, one it already needs, or one it leads to. */
function orTechWarning(row: ChildRow, item: NeededContext): string | undefined {
  const tech = typeof row.PrereqTech === 'string' ? row.PrereqTech : '';
  if (!tech) return undefined;
  if (tech === item.ownType) return 'a technology cannot need itself.';
  const c = item.component;
  // What it ends with, a new technology or a change to a game one.
  const needs = item.endRows('Technology_PrereqTechs').map((r) => String(r.PrereqTech));
  if (needs.includes(tech)) return 'it already needs this technology, so listing it here changes nothing.';
  // "Leads to" is a new technology's: a change adds the row to the other technology instead.
  if (isNew(c, 'technology') && (c.ext.leadsTo ?? []).includes(tech)) return 'it also leads to this technology, so each would need the other first: this way in can never be used.';
  return undefined;
}

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  // How the game applies each list is in docs/reference/game-code/ability-and-improvement-lists.md
  // (CvPlayerTechs::CanResearch, CvTeam::processTech).
  {
    table: 'Technology_ORPrereqTechs',
    add: 'Add a technology',
    parent: 'TechType',
    kinds: ['technology'],
    key: ['PrereqTech'],
    role: 'effect',
    label: 'Or needs one of these first',
    hint: 'Besides the technologies it needs, at least one of these must be researched first. Only three are read.\nNo technology in the game uses it, and the tech tree may not draw these lines.',
    columns: [{ column: 'PrereqTech', label: 'Technology', kind: 'ref', ref: TECHS, refTable: 'Technologies' }],
    describe: (_row, value) => `One of: ${value('PrereqTech')}`,
    rowsWarning: readsOnly('NUM_OR_TECH_PREREQS'), // CvTechClasses.cpp 161, 528
    rowWarning: orTechWarning,
  },
  {
    table: 'Technology_FreePromotions',
    make: 'promotion',
    add: 'Add a promotion',
    parent: 'TechType',
    kinds: ['technology'],
    key: ['PromotionType'],
    role: 'effect',
    label: 'A promotion for every unit that can take it',
    hint: 'For every unit you and your teammates have or make, if the promotion lists its type.\nIt comes once this technology is researched, for the units they have then and those they make later.',
    columns: [{ column: 'PromotionType', label: 'Promotion', kind: 'ref', ref: PROMOTIONS, refTable: 'UnitPromotions' }],
    describe: (_row, value) => `Every unit that can take it gets ${value('PromotionType')}`,
    rowWarning: promotionReachesNoUnit,
  },
  {
    table: 'Technology_DomainExtraMoves',
    add: 'Add extra moves',
    parent: 'TechType',
    kinds: ['technology'],
    key: ['DomainType'],
    role: 'effect',
    label: 'Extra moves for land or sea units',
    hint: 'For every such unit you and your teammates have, once it is researched.\nEach such unit moves this much further each turn. Land units carried over water by embarking get it as well.',
    columns: [
      {
        column: 'DomainType',
        label: 'Units',
        kind: 'ref',
        ref: { options: (DOMAINS.options ?? []).filter((o) => o.value === 'DOMAIN_LAND' || o.value === 'DOMAIN_SEA') },
        refTable: 'Domains',
        limit: { of: DOMAINS, why: 'only land and sea units are offered: an air unit’s moves are not its range, and no unit in the game moves any other way.' },
      },
      { column: 'Moves', label: 'Extra moves', kind: 'number', required: true, min: 1 },
    ],
    describe: (row, value) => `+${Number(row.Moves ?? 0)} moves for ${value('DomainType').toLowerCase()} units`,
  },

  {
    table: 'Technology_Flavors',
    add: 'Add a goal',
    parent: 'TechType',
    kinds: ['technology'],
    key: ['FlavorType'],
    role: 'ai',
    label: WORDS.aiWants,
    hint: 'The computer players use these to decide what to research; with none, they may never research it.\nYour advisors’ recommendations follow it too.',
    editField: 'Technology_Flavors',
    columns: [
      { column: 'FlavorType', label: 'Goal', kind: 'ref', ref: FLAVORS, refTable: 'Flavors' },
      { column: 'Flavor', label: 'How much', kind: 'number' },
    ],
    describe: (row, value) => `${value('FlavorType')} ${row.Flavor}`,
  },
  {
    table: 'Technology_TradeRouteDomainExtraRange',
    add: 'Add a land or sea route',
    parent: 'TechType',
    kinds: ['technology'],
    key: ['DomainType'],
    role: 'effect',
    label: 'Longer trade routes',
    hint: 'How much further trade routes reach, in tiles. Compass adds 10 for sea routes, Combustion 10 for land routes.',
    columns: [
      { column: 'DomainType', label: 'Routes over', kind: 'ref', ref: DOMAINS, refTable: 'Domains' },
      { column: 'Range', label: 'Extra tiles', kind: 'number' },
    ],
    describe: (row, value) => `Trade routes over ${value('DomainType').toLowerCase()} reach ${plural(Number(row.Range ?? 0), 'tile', 'tiles')} further`,
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Technology_TradeRouteDomainExtraRange', type: 'TECH_COMPASS', column: 'Range', value: 10, where: { DomainType: 'DOMAIN_SEA' }, hint: 'child:Technology_TradeRouteDomainExtraRange', shown: 'Compass adds 10' },
  { table: 'Technology_TradeRouteDomainExtraRange', type: 'TECH_COMBUSTION', column: 'Range', value: 10, where: { DomainType: 'DOMAIN_LAND' } },
];
