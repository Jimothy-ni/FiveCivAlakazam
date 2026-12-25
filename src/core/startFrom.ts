/**
 * A new item that starts from one of the game's own: "Make a new … from this" and "Create a new … based on …". Most kinds
 * copy the game's row (`row.new`). A technology, a civilization and an encyclopedia page are written fresh, so what they
 * can take of the game's own is set on them here, and {@link startsWith} says what that is. Browser-safe.
 */

import { civilizationStart, newConcept, newTechnology } from './factory';
import { baseChildRows, baseRow } from './schema/baseRows';
import { BASE_CIVILIZATIONS, TECHNOLOGIES } from './schema/civ5data';
import { DB_CIVILIZATIONS } from './schema/civ5db.generated';
import { freeTechSpot, TECHNOLOGIES_FIELDS } from './schema/tableFields/technologies';
import { groupSpecs } from './schema/tableFields/types';
import type { ChildRow, ModComponent } from './types';

type FreshKind = 'technology' | 'civilization' | 'concept';

/** What one of these takes from the game's own, for the note beside the button. */
const STARTS_WITH: Record<FreshKind, string> = {
  technology: 'A new one starts with its cost, its effects and what it requires, on a free square of its era. What it unlocks stays with the game’s own.',
  civilization: 'A new one starts with its look and its colours. You choose its leader, its ability and the names of its cities.',
  concept: 'A new one starts in the same section, with the same advisor. You write its words.',
};
const isFresh = (kind: string): kind is FreshKind => Object.hasOwn(STARTS_WITH, kind);

/** What a new item of `kind` made from the game's own starts with, in words. */
export const startsWith = (kind: string): string => (isFresh(kind) ? STARTS_WITH[kind] : 'A new one starts as a copy, and the game’s own stays as it is.');

/** The lists of a technology that are its own to copy; what other items need it for is theirs. */
const TECH_LISTS = ['Technology_PrereqTechs', 'Technology_ORPrereqTechs', 'Technology_FreePromotions', 'Technology_DomainExtraMoves', 'Technology_Flavors', 'Technology_TradeRouteDomainExtraRange'];
/** Its narration speaks the game's own quote, so a copy goes without. */
const NOT_COPIED = new Set(['speech']);

function technologyFrom(type: string): ModComponent | undefined {
  const base = baseRow('Technologies', type);
  if (!base || typeof base.Era !== 'string') return undefined;
  const made = newTechnology(undefined, base.Era);
  const effects = TECHNOLOGIES_FIELDS.groups.filter((g) => !NOT_COPIED.has(g.id)).flatMap(groupSpecs)
    .filter(({ column }) => base[column] !== undefined && base[column] !== 0 && base[column] !== '')
    .map(({ column }) => [column, base[column]!]);
  const lists = Object.fromEntries(TECH_LISTS.flatMap((table) => {
    const added = baseChildRows(table, type) as ChildRow[];
    return added.length ? [[table, { added: added.map((r) => ({ ...r })) }]] : [];
  }));
  // One that requires nothing (Agriculture) keeps what a new technology of its era requires.
  const requires = (lists.Technology_PrereqTechs?.added ?? []).map((r) => TECHNOLOGIES.find((t) => t.type === r.PrereqTech)?.gridX ?? -1);
  // To the right of all it requires, as the tree's lines run.
  const spot = requires.length ? freeTechSpot(base.Era, undefined, Math.max(...requires)) : undefined;
  return {
    ...made,
    columns: { ...made.columns, ...Object.fromEntries(effects), ...(base.Cost !== undefined ? { Cost: base.Cost } : {}), ...(spot ? { GridX: spot.gridX, GridY: spot.gridY } : {}) },
    lists: { ...made.lists, ...lists },
  } as ModComponent;
}

function civilizationFrom(type: string): ModComponent | undefined {
  const looks = BASE_CIVILIZATIONS.find((c) => c.civ === type);
  const colours = DB_CIVILIZATIONS.find((c) => c.type === type);
  if (!looks || !colours) return undefined;
  const [made] = civilizationStart();
  // The game's "secondary" colour is the one that shows most; here that one is the primary.
  return { ...made, ext: { ...made.ext, borrowArtFromCiv: type, borrowSceneFromLeader: looks.leader, primaryColor: { ...colours.secondaryColor }, secondaryColor: { ...colours.primaryColor } } };
}

function conceptFrom(type: string): ModComponent | undefined {
  const base = baseRow('Concepts', type);
  if (!base?.CivilopediaHeaderType) return undefined;
  const made = newConcept();
  return { ...made, columns: { ...made.columns, CivilopediaHeaderType: base.CivilopediaHeaderType, ...(base.Advisor ? { Advisor: base.Advisor } : {}) } };
}

/** A new item written fresh, set up from the game's `type`; undefined for another kind, or an item nothing can be taken from. */
export function freshFrom(kind: string, type: string): ModComponent | undefined {
  return kind === 'technology' ? technologyFrom(type) : kind === 'civilization' ? civilizationFrom(type) : kind === 'concept' ? conceptFrom(type) : undefined;
}
