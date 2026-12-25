/**
 * What makes a Great Work of this mod in a game, read over the items as they end: the names
 * and buildings that bring it in, the technologies that reveal dig sites, and the words for all of it, shared by the
 * generator, validation and the editor. Apart from schema/greatWorks.ts, which the list specs read, because it reads
 * item views (a cycle otherwise). The game's code: docs/reference/game-code/religions-great-works-routes.md, Part 2.
 */

import type { ModComponent, ModProject } from './types';
import { isNew, isTweak } from './types';
import { componentTypeName } from './ids';
import { andList, quotedName } from './format';
import { ERAS, TECHNOLOGIES } from './schema/civ5data';
import { itemView, viewOfType, type ItemViewContext } from './itemView';
import { ARTIFACT, WRITING, carriedKind, greatWorkFacts, greatWorkKind, isOn } from './schema/greatWorks';

/** The technologies that reveal dig sites, as this mod leaves them (the game's Archaeology, unless changed), with their eras. */
function digSiteTechs(ctx: ItemViewContext): { name: string; era: string }[] {
  const out: { name: string; era: string }[] = [];
  const on = (type: string) => isOn(viewOfType('Technologies', type, ctx)?.get('TriggersArchaeologicalSites'));
  for (const t of TECHNOLOGIES) if (on(t.type)) out.push({ name: t.label, era: t.era });
  for (const c of ctx.project?.components ?? []) {
    if (!isNew(c, 'technology')) continue;
    if (on(componentTypeName('technology', c, ctx.prefix))) out.push({ name: c.name.trim() || 'Unnamed', era: String(c.columns.Era ?? '') });
  }
  return out;
}

const eraIndex = (era: string) => ERAS.findIndex((e) => e.type === era);

/**
 * Why an artifact's era has dig sites only in some games, or undefined when most games have them: an era after the
 * latest era of a technology that reveals dig sites (the Industrial, by default).
 */
export function lateEraWords(era: unknown, ctx: ItemViewContext): string | undefined {
  if (typeof era !== 'string' || eraIndex(era) < 0) return undefined;
  const techs = digSiteTechs(ctx);
  const latest = Math.max(eraIndex('ERA_INDUSTRIAL'), ...techs.map((t) => eraIndex(t.era)));
  if (eraIndex(era) <= latest) return undefined;
  const by = techs.length ? andList(techs.map((t) => `${t.name} (${ERAS.find((e) => e.type === t.era)?.label ?? 'its'} era)`)) : 'a technology that reveals them';
  return `dig sites of the ${ERAS[eraIndex(era)]!.label} era only appear in a game started in a later era. The map stops recording what happened on it once someone learns ${by}, and the sites the game makes up are always from an era before the most advanced player’s. In most games it is never found`;
}

/** Who makes a Great Work in this mod: the names that carry it (a new unit's or a change's), and the buildings that give it. */
interface WorkMakers {
  /** Each name carrying it: the item that holds the name, the name in words, and the Great Person's unit (its base, or the game row a change edits). */
  names: { componentId: string; item: string; name: string; unit: string | undefined }[];
  /** Each building of this mod (new or changed) that gives it free when built, and whether it has a slot of the work's kind. */
  buildings: { componentId: string; item: string; fits: boolean }[];
}

/**
 * The names and buildings of this mod that make a Great Work, read from what each item adds (a name row of a new unit or
 * of a change to a game unit, a building's "Free Great Work when built"). The rows an item keeps from the game never
 * name this mod's work, so the added ones are all there is.
 */
export function workMakers(project: ModProject | undefined, type: string, ctx: ItemViewContext = { project, prefix: '' }): WorkMakers {
  const slot = greatWorkKind(greatWorkFacts(project, type, ctx.prefix)?.workClass)?.slot;
  const names: WorkMakers['names'] = [];
  const buildings: WorkMakers['buildings'] = [];
  for (const c of project?.components ?? []) {
    for (const row of c.lists?.Unit_UniqueNames?.added ?? []) {
      if (row.GreatWorkType !== type) continue;
      const unit = isTweak(c) ? (c.area === 'unit' ? c.row.existing : undefined) : 'new' in c.row ? (c.row.new ?? undefined) : undefined;
      names.push({ componentId: c.id, item: c.name.trim() || 'Unnamed', name: String(row.UniqueName ?? ''), unit });
    }
    if ((isNew(c, 'building') || (isTweak(c) && c.area === 'building')) && c.columns.FreeGreatWork === type) {
      const v = itemView(c, ctx);
      buildings.push({ componentId: c.id, item: c.name.trim() || 'Unnamed', fits: !!slot && v.get('GreatWorkSlotType') === slot && Number(v.get('GreatWorkCount') ?? 0) >= 1 });
    }
  }
  return { names, buildings };
}

/**
 * How a Great Work of this mod reaches a game, in words (the preview's lines and the editor's note): found by
 * archaeologists, carried by names, given by buildings, or nothing at all. The game's code: religions-great-works-routes.md
 * Part 2, "Four ways a work enters play".
 */
export function greatWorkWhereWords(w: Pick<ModComponent, 'columns'>, makers: WorkMakers, ctx: ItemViewContext): string[] {
  const kind = w.columns.GreatWorkClassType;
  const carried = carriedKind(kind);
  const found = kind === ARTIFACT || (kind === WRITING && isOn(w.columns.ArchaeologyOnly));
  const out: string[] = [];
  if (kind === ARTIFACT) {
    const late = lateEraWords(w.columns.EraType, ctx);
    out.push(late ? `Found by archaeologists, but ${late}.` : 'Found by archaeologists: a dig site of its kind and era may give it, at random among the artifacts made for both.');
  }
  if (makers.names.length > 0) {
    const names = andList(makers.names.map((n) => `${n.name.trim() ? quotedName(n.name) : '“no name yet”'} (${n.item})`));
    out.push(
      carried
        ? `Carried by ${makers.names.length === 1 ? 'the name' : 'the names'} ${names}: a Great Person with that name makes it. The game picks each new Great Person’s name at random from those of its kind not yet used, so with other names to draw from it may not come up in a game.`
        : `${makers.names.length === 1 ? 'The name' : 'The names'} ${names} still ${makers.names.length === 1 ? 'carries' : 'carry'} it, but it is ${greatWorkKind(kind)?.one ?? 'a kind of work'}, which no Great Person of the game makes. The game allows it, but may show nothing for it on the Great Person’s page. Not tried in a game yet.`
    );
  }
  const fits = makers.buildings.filter((b) => b.fits);
  const misfits = makers.buildings.filter((b) => !b.fits);
  if (fits.length > 0) out.push(`Given free when built: each city that builds ${andList(fits.map((b) => quotedName(b.item)))} gets it, in the building’s first slot.`);
  if (misfits.length > 0) out.push(`Given free with ${andList(misfits.map((b) => quotedName(b.item)))}, which cannot hold it: there is no slot of its kind there. Give the building a slot of this kind, or choose another building.`);
  if (!found && makers.names.length === 0 && makers.buildings.length === 0) {
    out.push('Nothing in this mod makes it yet: no Great Person’s name carries it and no building gives it, so it never appears in a game.');
  }
  return out;
}

