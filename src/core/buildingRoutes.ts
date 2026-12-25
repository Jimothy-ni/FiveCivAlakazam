/**
 * How this mod gives buildings free, by the game's routes: in every city, by a unique ability's free building
 * (Traits.FreeBuilding: CvPlayer.cpp 625-628, changeFreeBuildingCount 17949-17980, CvCity::init 379-388) or another
 * building's (Buildings.FreeBuilding, a kind of building: CvPlayer::processBuilding 8213-8217); in the city of a
 * building (Buildings.FreeBuildingThisCity, the Great Library's); in every city captured, by an ability's or a policy's
 * free building on conquest (CvPlayer::acquireCity 2340-2370); in the first city only, among a civilization's starting
 * buildings (Civilization_FreeBuildingClasses, CvCity.cpp 518-541). None of them waits for the building's technology.
 * Browser-safe, no React.
 */

import { possessive, quotedName } from './format';
import { itemView, type ItemView } from './itemView';
import { DB_BUILDINGS } from './schema/civ5db.generated';
import { isNew, isTweak, type ModComponent } from './types';

/** An item of this mod in words. */
export const named = (c: ModComponent) => quotedName(c.name);

interface FreeBuilding {
  where: 'every' | 'here' | 'captured' | 'first';
  /** The building's Type, or its class (`byClass`). */
  value: string;
  byClass: boolean;
  /** The box that names it, and its words in a sentence. */
  field: string;
  what: string;
  /** Whether the item sets it itself, not its base or another change. */
  own: boolean;
}

/** The buildings an item gives as it ends: a new one, or a change to the game's own. */
export function freeBuildingsOf(view: ItemView): FreeBuilding[] {
  const c = view.component;
  if (!c) return [];
  const fresh = isNew(c, 'civilization');
  const out: FreeBuilding[] = [];
  const add = (value: unknown, more: Omit<FreeBuilding, 'value'>) => {
    if (typeof value === 'string' && value) out.push({ value, ...more });
  };
  const area = isTweak(c) || !fresh ? view.area : 'trait';
  if (area === 'trait') {
    const read = (column: string) => ({ value: fresh ? view.value('Traits', column) : view.get(column), own: fresh || view.changed(column) });
    const every = read('FreeBuilding');
    const captured = read('FreeBuildingOnConquest');
    add(every.value, { where: 'every', byClass: false, field: 'FreeBuilding', what: 'the unique ability’s free building', own: every.own });
    add(captured.value, { where: 'captured', byClass: false, field: 'FreeBuildingOnConquest', what: 'the building the unique ability gives in conquered cities', own: captured.own });
  }
  if (area === 'policy') add(view.get('FreeBuildingOnConquest'), { where: 'captured', byClass: false, field: 'FreeBuildingOnConquest', what: 'the building this policy gives in conquered cities', own: view.changed('FreeBuildingOnConquest') });
  if (area === 'building') {
    add(view.get('FreeBuilding'), { where: 'every', byClass: true, field: 'FreeBuilding', what: 'the free building it gives in every city', own: view.changed('FreeBuilding') });
    add(view.get('FreeBuildingThisCity'), { where: 'here', byClass: true, field: 'FreeBuildingThisCity', what: 'the free building it gives in its city', own: view.changed('FreeBuildingThisCity') });
  }
  if (view.area === 'civilization') {
    const table = 'Civilization_FreeBuildingClasses';
    const own = new Set((view.ownEdit(table)?.added ?? []).map((r) => r.BuildingClassType));
    for (const r of view.rows(table)) add(r.BuildingClassType, { where: 'first', byClass: true, field: table, what: 'a building it starts with', own: own.has(r.BuildingClassType!) });
  }
  return out;
}

/** Every item of this mod that gives the view's building free, and how. */
function giversOf(view: ItemView): { by: ModComponent; gives: FreeBuilding }[] {
  const type = view.ownType;
  const cls = view.get('BuildingClass');
  if (!type) return [];
  return (view.project?.components ?? [])
    .filter((c) => c.id !== view.component?.id)
    .flatMap((by) => freeBuildingsOf(itemView(by, view.context)).filter((g) => g.value === (g.byClass ? cls : type)).map((gives) => ({ by, gives })));
}

/** One way a building is given ({@link giversOf}), in words: where, and by what. */
interface Route {
  where: FreeBuilding['where'];
  by: string;
  /** Given by something a player has once (a wonder), so in one city only. */
  once: boolean;
}

export function routesOf(view: ItemView): Route[] {
  return giversOf(view).map(({ by, gives }) => {
    const change = isTweak(by) ? 'the change ' : '';
    const words = by.area === 'building' ? `the building ${named(by)}` : isNew(by, 'civilization') ? `${possessive(named(by))} ${gives.where === 'first' ? 'starting buildings' : 'ability'}` : `${change}${named(by)}`;
    const mode = isNew(by, 'building') ? by.ext.availability.mode : undefined;
    const kind = isTweak(by) && by.area === 'building' ? DB_BUILDINGS.find((b) => b.type === by.row.existing)?.kind : undefined;
    return { where: gives.where, by: words, once: gives.where === 'here' && (mode === 'wonder' || mode === 'national' || kind === 'worldWonder' || kind === 'nationalWonder') };
  });
}
