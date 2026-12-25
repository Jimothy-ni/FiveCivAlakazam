/**
 * The game rules of where a resource comes from, written once over
 * the item as it ends (./itemRules.ts), for a new resource and a change alike. The game code read is in
 * docs/reference/game-code/resource-placement.md; the file and line are with each rule.
 *
 * The random map scripts place only the game's own resources: every map type places them through AssignStartingPlots.lua,
 * which knows each one by its game name (DLC/Expansion2/Gameplay/Lua/AssignStartingPlots.lua 519-597) and never walks the
 * Resources table for others. A ready-made map with random resources places every resource, a mod's too, by its settings
 * (../schema/resourcePlacement.ts). Elsewhere a resource a mod adds reaches a game only through 5CAM's own script, “Scatter
 * it over the map” (../resourceScatter.ts), or one of the ways the game's code gives a resource without the map, each a box
 * of 5CAM:
 * - a building's “Resources it provides” (Building_ResourceQuantity; CvCity.cpp 5976-5985),
 * - a unique ability's “A resource in your first cities” (Trait_FreeResourceFirstXCities; CvCity.cpp 420-435),
 * - “Every player starts with this many” (StartingResourceQuantity; CvPlayer.cpp 1295-1307),
 * - “Given by mercantile city-states” (OnlyMinorCivs; CvMinorCivAI.cpp 2374-2431), the only tiles such a resource may be put on
 *   (CvPlot.cpp 5659-5675),
 * - “Belongs to a civilization's ability” with an ability that hands out unique luxuries (CivilizationType with
 *   Traits.UniqueLuxuryCities and UniqueLuxuryQuantity; CvTraitClasses.cpp 1948-2006).
 *
 * An improvement that turns it up on a worked tile (Improvement_ResourceTypes.DiscoveryRand; CvPlot.cpp 440-505) is not one:
 * the tile shows the resource and gains its yields, but its owner is never credited with it ('resource.discoveryNotCounted').
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { columnLabel } from '../schema/tableFields';
import { childTableSpec, rowAmount } from '../schema/childTables';
import { fieldLabel } from '../schema/fieldLabels';
import { BASE_CHILD, BASE_MAIN } from '../schema/baseRows.generated';
import { gameRowView, itemType, itemView, viewOfType, type ItemView, type ViewIndex } from '../itemView';
import { gameNameOf } from '../generate/shared';
import { DB_CIVILIZATIONS } from '../schema/civ5db.generated';
import { andList, plural, quotedName } from '../format';
import { SCATTER_FIELD, scatterOf } from '../resourceScatter';
import { RANDOM_RESOURCE_MAPS_WORDS, SCATTER_LABEL } from '../schema/resourcePlacement';
import { DISCOVERY_LABEL } from '../schema/childTables/resources';
import { componentTypeName } from '../ids';
import { isNew, isTweak } from '../types';
import { isYes as on } from '../yes';
import { num, set } from '../cells';

/**
 * The resources the game's random maps place, by game name: those AssignStartingPlots.lua names (519-597), which every
 * map script of the game uses, and the two artifact resources the game's own code places for archaeology
 * (CvGame.cpp 11456-11460).
 */
const MAP_PLACED_RESOURCES: ReadonlySet<string> = new Set([
  'RESOURCE_WHEAT', 'RESOURCE_COW', 'RESOURCE_DEER', 'RESOURCE_BANANA', 'RESOURCE_FISH', 'RESOURCE_SHEEP', 'RESOURCE_STONE',
  'RESOURCE_IRON', 'RESOURCE_HORSE', 'RESOURCE_COAL', 'RESOURCE_OIL', 'RESOURCE_ALUMINUM', 'RESOURCE_URANIUM',
  'RESOURCE_WHALE', 'RESOURCE_PEARLS', 'RESOURCE_IVORY', 'RESOURCE_FUR', 'RESOURCE_SILK', 'RESOURCE_DYE', 'RESOURCE_SPICES',
  'RESOURCE_SUGAR', 'RESOURCE_COTTON', 'RESOURCE_WINE', 'RESOURCE_INCENSE', 'RESOURCE_GOLD', 'RESOURCE_SILVER', 'RESOURCE_GEMS',
  'RESOURCE_MARBLE', 'RESOURCE_COPPER', 'RESOURCE_SALT', 'RESOURCE_CITRUS', 'RESOURCE_TRUFFLES', 'RESOURCE_CRAB',
  'RESOURCE_COCOA', 'RESOURCE_BISON',
  'RESOURCE_ARTIFACTS', 'RESOURCE_HIDDEN_ARTIFACTS',
]);

const BONUS = 'RESOURCECLASS_BONUS';

/** Lists that give a resource: a building's supply (counted), an ability's resource on its first cities' tiles. */
const PROVIDES = 'Building_ResourceQuantity';
const FIRST_CITIES = 'Trait_FreeResourceFirstXCities';
/** The resource's own list of improvements; a row's DiscoveryRand turns it up on a worked tile, uncounted (CvPlot.cpp 440-505). */
const CONNECTS = 'Improvement_ResourceTypes';
/**
 * Lists of things that need a supply of a resource, with the column of the amount: a unit (CvUnit canTrain), a building,
 * a project, a route (a route is still built without it, G143, but the player goes short).
 */
const NEEDS: readonly (readonly [string, string])[] = [
  ['Unit_ResourceQuantityRequirements', 'Cost'],
  ['Building_ResourceQuantityRequirements', 'Cost'],
  ['Project_ResourceQuantityRequirements', 'Quantity'],
  ['Route_ResourceQuantityRequirements', 'Cost'],
];
/** Lists of buildings that need a tile of a resource near the city, connected (CvCity canConstruct, Building_LocalResource*). */
const NEEDS_NEARBY_ALL = 'Building_LocalResourceAnds';
const NEEDS_NEARBY_ANY = 'Building_LocalResourceOrs';

interface Giver {
  /** What gives it, in words: a building's name, a civilization's (for its ability). */
  name: string;
  how: 'building' | 'firstCities';
}

/** The words of a list's box as the editor of that kind of item shows them. */
const listWords = (kind: 'civilization' | 'building', table: string) => fieldLabel(kind, table)?.label ?? childTableSpec(table)?.label ?? table;
/** A column's box, in quotes. */
const box = (column: string) => `“${columnLabel('Resources', column)}”`;
const quoted = (names: string[]) => andList([...new Set(names)].map(quotedName));

/** An item of a game name in words: this mod's own item by the name typed for it, else the game's name. */
function nameOfType(view: ItemView, type: string): string {
  const own = (view.project?.components ?? []).find((c) => !isTweak(c) && itemType(c, view.prefix) === type);
  return own?.name.trim() || gameNameOf(type);
}

interface Pass {
  givers: Map<string, Giver[]>;
  /** What needs a supply of each resource, by name. */
  needers: Map<string, string[]>;
  /** What needs a tile of each resource near the city, by name. */
  nearby: Map<string, string[]>;
}

/**
 * What gives each resource and what needs one, in this pass: every list of this mod (its own items' and its changes', as
 * they end), and the game's rows of the giving list as this mod's changes leave them. Worked out once per pass.
 */
const passCache = new WeakMap<ViewIndex, Pass>();
function pass(view: ItemView): Pass {
  const ix = view.context.index!;
  const known = passCache.get(ix);
  if (known) return known;
  const out: Pass = { givers: new Map(), needers: new Map(), nearby: new Map() };
  const add = <T>(m: Map<string, T[]>, type: unknown, x: T) => {
    if (set(type)) (m.get(type) ?? m.set(type, []).get(type)!).push(x);
  };
  const seen = new Set<string>();
  const read = (v: ItemView, name: string) => {
    for (const r of v.rows(PROVIDES)) if (num(r.Quantity) > 0) add(out.givers, r.ResourceType, { name, how: 'building' as const });
    for (const r of v.rows(FIRST_CITIES)) if (num(r.ResourceQuantity) > 0 && num(r.NumCities) > 0) add(out.givers, r.ResourceType, { name, how: 'firstCities' as const });
    for (const [t, col] of NEEDS) for (const r of v.rows(t)) if (rowAmount(t, r, col) > 0) add(out.needers, r.ResourceType, name);
    for (const r of v.rows(NEEDS_NEARBY_ALL)) add(out.nearby, r.ResourceType, name);
    // "Any one of these": a need only when the resource is the only one listed.
    const any = v.rows(NEEDS_NEARBY_ANY);
    if (any.length === 1) add(out.nearby, any[0]!.ResourceType, name);
  };
  for (const c of view.project?.components ?? []) {
    const type = itemType(c, view.prefix);
    if (isTweak(c) && type) seen.add(`${c.area}\u0000${type}`);
    read(itemView(c, view.context), (!isTweak(c) ? c.name.trim() : '') || gameNameOf(type ?? ''));
  }
  // The game's buildings that provide a resource (the Recycling Center's Aluminum), unless a change of this mod read them above.
  for (const building of Object.keys(BASE_CHILD[PROVIDES]?.rows ?? {})) {
    if (!seen.has(`building\u0000${building}`)) read(gameRowView('building', building, view.context), gameNameOf(building));
  }
  passCache.set(ix, out);
  return out;
}

/** How a resource reaches players besides the game's own maps: on a tile (scattered, an ability's first cities), or as a supply. */
function waysOf(view: ItemView, own: string) {
  const givers = pass(view).givers.get(own) ?? [];
  const firstCities = givers.filter((g) => g.how === 'firstCities');
  const buildings = givers.filter((g) => g.how === 'building');
  const scattered = scatterOf(view.component) !== undefined;
  const starts = num(view.get('StartingResourceQuantity')) > 0;
  return { firstCities, buildings, scattered, starts, tile: firstCities.length > 0 || scattered, supply: buildings.length > 0 || starts };
}

/**
 * The civilization a resource belongs to (CivilizationType): its name, how many cities get a unique luxury and how many
 * copies, summed over every ability its leader has (CvTraitClasses.cpp 1376-1377), and the resources that belong to it in
 * the order the game hands them out.
 */
function civilizationLuxuries(view: ItemView, civ: string) {
  const ctx = view.context;
  const own = (view.project?.components ?? []).find((c) => isNew(c, 'civilization') && componentTypeName('civilization', c, view.prefix) === civ);
  let cities = 0;
  let copies = 0;
  if (own) {
    const v = itemView(own, ctx);
    cities = num(v.value('Traits', 'UniqueLuxuryCities'));
    copies = num(v.value('Traits', 'UniqueLuxuryQuantity'));
  } else {
    // A game civilization: its leaders' abilities (Civilization_Leaders, Leader_Traits), as this mod's changes leave them.
    const listed = (viewOfType('Civilizations', civ, ctx)?.rows('Civilization_Leaders') ?? []).map((r) => String(r.LeaderheadType ?? '')).filter(Boolean);
    const leaders = listed.length > 0 ? listed : DB_CIVILIZATIONS.filter((c) => c.type === civ).map((c) => c.leader);
    const traits = leaders.flatMap((l) => gameRowView('leader', l, ctx).rows('Leader_Traits').map((r) => String(r.TraitType ?? ''))).filter(Boolean);
    for (const t of traits) {
      const tv = viewOfType('Traits', t, ctx);
      cities += num(tv?.get('UniqueLuxuryCities'));
      copies += num(tv?.get('UniqueLuxuryQuantity'));
    }
  }
  // The game gives a city its Nth unique luxury by walking the resources in their order (CvTraitClasses.cpp 1984-1998): the
  // game's first, then this mod's in the order they are written.
  const order: string[] = [];
  for (const type of Object.keys(BASE_MAIN.Resources?.rows ?? {})) {
    if (viewOfType('Resources', type, ctx)?.get('CivilizationType') === civ) order.push(type);
  }
  for (const c of view.project?.components ?? []) {
    if (!isNew(c, 'resource')) continue;
    const type = componentTypeName('resource', c, view.prefix);
    if (itemView(c, ctx).get('CivilizationType') === civ) order.push(type);
  }
  const name = own?.name.trim() || gameNameOf(civ);
  return { name, cities, copies, order };
}

/** The ways this mod could give a resource, each a box of the editor, for a message. A change's own boxes are named without a tab. */
function waysIn(view: ItemView, bonus: boolean): string {
  const tab = (t: string) => (view.mode === 'new' ? ` (${t})` : '');
  const firstCities = `a civilization’s unique ability that puts it in its first cities (“${listWords('civilization', FIRST_CITIES)}”, on the civilization’s Unique ability tab, under Resources)`;
  if (bonus) return firstCities;
  const building = `a building of this mod that provides it (“${listWords('building', PROVIDES)}”, on the building’s Basics tab)`;
  const starts = `${box('StartingResourceQuantity')}${tab('What it gives')}`;
  const cityStates = `${box('OnlyMinorCivs')}${tab('What it gives')}`;
  return `${building}, ${firstCities}, ${starts}, or ${cityStates}`;
}

/** The ready-made maps' share: whether their random placement may put the resource on the map. */
const readyMade = (view: ItemView) =>
  ` ${RANDOM_RESOURCE_MAPS_WORDS.replace(/^the/, 'The')} do place it, where its placement settings${view.mode === 'new' ? ' under Where it appears' : ''} allow.`;

/** Why no tile of any map can hold it (CvPlot::canHaveResource, CvPlot.cpp 1848-1945), as the boxes to mend; undefined when some can. */
function nowhere(view: ItemView): string | undefined {
  const terrains = view.rows('Resource_TerrainBooleans').map((r) => r.TerrainType);
  const underFeatures = view.rows('Resource_FeatureBooleans').length > 0 ? view.rows('Resource_FeatureTerrainBooleans').map((r) => r.TerrainType) : [];
  const land = [...terrains, ...underFeatures];
  if (land.length === 0) return 'it is allowed on no terrain. Add some';
  // Hills and flat land are asked about on land only: a water tile is neither.
  if (!land.some((t) => t === 'TERRAIN_COAST' || t === 'TERRAIN_OCEAN') && !on(view.get('Hills')) && !on(view.get('Flatlands'))) return `both ${box('Hills')} and ${box('Flatlands')} are off. Switch one on`;
  if (num(view.get('MinLatitude')) > num(view.get('MaxLatitude'))) return 'its latitude band starts above where it ends. Swap the two numbers';
  return undefined;
}

export const RESOURCE_RULES: ItemRule[] = [
  {
    // A resource nothing gives outside the ready-made maps with random resources. The random map scripts place only
    // the game's own resources (AssignStartingPlots.lua 519-597); a ready-made map with random resources runs World
    // Builder's random placement, which walks every resource (CvGame.cpp 428-458, CvWorldBuilderMapLoader.cpp 2107-2153,
    // WorldBuilderRandomItems.lua 256-280). A bonus resource counts only on a tile unless something needs a supply of it:
    // trade and a city-state's ally take only luxury and strategic ones (CvDealClasses.cpp 416-418, CvMinorCivAI.cpp 5562).
    id: 'resource.wayIntoAGame',
    areas: ['resource'],
    columns: ['OnlyMinorCivs', 'StartingResourceQuantity', 'CivilizationType', 'ResourceClassType'],
    ext: ['scatterPerCivilization'],
    byOwnType: 'what gives it names its own Type, and the map scripts know the game’s resources by theirs',
    check: (view) => {
      const own = view.ownType;
      if (!own || (view.mode === 'existing' && MAP_PLACED_RESOURCES.has(own))) return [];
      // Belonging to a civilization, and city-states, are the next rules' (they say when those give nothing).
      if (set(view.get('CivilizationType')) || on(view.get('OnlyMinorCivs'))) return [];
      const kind = view.get('ResourceClassType');
      const bonus = kind === BONUS;
      const ways = waysOf(view, own);
      const { needers, nearby } = pass(view);
      const supplyNeeds = needers.get(own) ?? [];
      const tileNeeds = nearby.get(own) ?? [];
      const field = view.mode === 'new' ? SCATTER_FIELD : view.fieldOf('StartingResourceQuantity');
      const enough = ways.tile || (ways.supply && (!bonus || supplyNeeds.length > 0));
      if (!enough) {
        // What is wrong and the nearest way out first; which maps are meant and the other ways behind "More".
        const first =
          view.mode === 'new'
            ? `the random map scripts never place it. Switch on “${SCATTER_LABEL}” (Where it appears) to put it on every new map.`
            : 'the random map scripts never place it (they leave it out), and with this change nothing else gives it on their maps.';
        const why = `${view.mode === 'new' ? ' The scripts place only the game’s own resources, each by name.' : ''}${
          bonus ? ' A bonus resource counts only on a tile, unless something needs a supply of it.' : ''
        } ${view.mode === 'new' ? 'Other ways to give it' : `Give it a way ${bonus ? 'onto a tile' : 'in'}`}: ${waysIn(view, bonus)}.`;
        // What it leaves stranded, each named once: what needs a supply of it, and the buildings that need a
        // tile of it near the city (all of a list, or the only one of a choice), which nothing then places.
        const supply = [...new Set(supplyNeeds)];
        const tile = [...new Set(tileNeeds)];
        const needs = [
          supply.length > 0 ? `${quoted(supply)} ${supply.length > 1 ? 'need' : 'needs'} a supply of it that nothing gives` : '',
          tile.length > 0 && !ways.tile ? `${quoted(tile)} ${tile.length > 1 ? 'need' : 'needs'} a tile of it near the city, which nothing places, so ${tile.length > 1 ? 'they' : 'it'} can never be built there` : '',
        ].filter(Boolean);
        return [{ severity: 'warning', field, message: `${first}${needs.length ? ` Until then ${needs.join('; and ')}.` : ''}\n${`${why}${readyMade(view)}`.trim()}` }];
      }
      if (tileNeeds.length > 0 && !ways.tile) {
        const tileNeedsOnce = [...new Set(tileNeeds)];
        return [
          {
            severity: 'warning',
            field,
            message: `${quoted(tileNeedsOnce)} ${tileNeedsOnce.length > 1 ? 'need' : 'needs'} a tile of it near the city, but nothing of this mod puts it on a tile (a building’s supply and a starting amount do not), and the random map scripts never place it, so on their maps ${tileNeedsOnce.length > 1 ? 'they' : 'it'} can never be built.${readyMade(view)} Give it a way onto a tile: ${view.mode === 'new' ? `“${SCATTER_LABEL}” (Where it appears), which puts it on every new map, or ` : ''}${waysIn(view, true)}.`,
          },
        ];
      }
      return [];
    },
  },
  {
    // A resource that belongs to a civilization's ability (CivilizationType) is handed out only by an ability with unique
    // luxuries: the Nth city that qualifies gets UniqueLuxuryQuantity of the Nth resource of the civilization, in the game's
    // order of resources, up to UniqueLuxuryCities, both summed over the leader's abilities (CvTraitClasses.cpp 1376-1377,
    // 1948-2006). World Builder's random placement refuses it (CvPlot.cpp 1924-1927); the random map scripts never read the
    // column, so a game resource they place keeps its place. Quiet when another way gives it.
    id: 'resource.civilizationLuxury',
    areas: ['resource'],
    columns: ['CivilizationType'],
    byOwnType: 'its place among the civilization’s resources is its own Type’s',
    check: (view) => {
      const civ = view.get('CivilizationType');
      const own = view.ownType;
      if (!set(civ) || !own) return [];
      const ways = waysOf(view, own);
      const cityState = on(view.get('OnlyMinorCivs'));
      if (ways.buildings.length > 0 || ways.starts || ways.firstCities.length > 0 || cityState) return [];
      const { name, cities, copies, order } = civilizationLuxuries(view, civ);
      const field = view.fieldOf('CivilizationType');
      const label = box('CivilizationType');
      const mapPlaced = view.mode === 'existing' && MAP_PLACED_RESOURCES.has(own);
      const where = mapPlaced
        ? 'The random map scripts still place it, but the ready-made maps that place resources at random no longer do.'
        : 'The random map scripts never place it, and a resource that belongs to a civilization is never placed at random either.';
      const citiesBox = `“${columnLabel('Traits', 'UniqueLuxuryCities')}”`;
      if (cities <= 0) {
        return [{ severity: 'warning', field, message: `${label} names ${name}, whose unique ability hands out no unique luxuries (its ${citiesBox} is 0), so ${name} never gets it this way. ${where} Give that ability unique luxuries, or clear ${label}.` }];
      }
      if (copies <= 0) {
        return [{ severity: 'warning', field, message: `${label} names ${name}, whose ability hands out unique luxuries with “${columnLabel('Traits', 'UniqueLuxuryQuantity')}” 0, so its cities get none of them. ${where} Set it to 1 or more on that ability.` }];
      }
      const at = order.indexOf(own) + 1;
      if (at > cities) {
        const others = order.slice(0, cities).map((t) => nameOfType(view, t));
        return [{ severity: 'warning', field, message: `${label} names ${name}, whose ability hands out ${cities} unique ${cities === 1 ? 'luxury' : 'luxuries'}, one per city, in the game’s order: ${andList(others)} come first, so this one is never given. ${where} Raise ${citiesBox} on that ability to ${at}, or clear ${label}.` }];
      }
      return [];
    },
  },
  {
    // The other side of the rule above: an ability that hands out more unique luxuries than there are resources that belong
    // to its civilization gives those cities nothing (CvTraitClasses.cpp 1984-2006).
    id: 'trait.uniqueLuxuriesExist',
    areas: ['civilization', 'trait'],
    columns: ['UniqueLuxuryCities'],
    byOwnType: 'which resources belong to the civilization names its Type',
    check: (view) => {
      const table = view.mode === 'new' ? 'Traits' : view.table;
      if (table !== 'Traits' || !view.ownType || num(view.value(table, 'UniqueLuxuryCities')) <= 0) return [];
      // The civilization with the ability: this new one, or those whose leader has the game's, as this mod leaves them.
      const civs =
        view.mode === 'new'
          ? [view.ownType]
          : DB_CIVILIZATIONS.filter((c) => c.leader && gameRowView('leader', c.leader, view.context).rows('Leader_Traits').some((r) => r.TraitType === view.ownType)).map((c) => c.type);
      const field = view.fieldOf('UniqueLuxuryCities', table);
      return civs.flatMap((civ): RuleIssue[] => {
        const { name, cities, order } = civilizationLuxuries(view, civ);
        if (order.length >= cities) return [];
        const have = order.length === 0 ? 'no resource belongs' : `only ${plural(order.length, 'resource', 'resources')} ${order.length === 1 ? 'belongs' : 'belong'}`;
        const other = `To give one of the game’s resources, use “${listWords('civilization', FIRST_CITIES)}” instead.`;
        return [{ severity: 'warning', field, message: `${plural(cities, 'city gets', 'cities get')} a unique luxury, but ${have} to ${name}, so ${order.length === 0 ? 'nothing is given' : 'the rest get none'}. Make ${order.length === 0 ? 'a resource' : 'more resources'} and choose ${name} under ${box('CivilizationType')} on ${order.length === 0 ? 'it' : 'each'}. ${other}` }];
      });
    },
  },
  {
    // “Given by mercantile city-states” (OnlyMinorCivs). Each mercantile city-state gets one such resource, picked at
    // random, on its first city's tile (CvMinorCivAI.cpp 2374-2431), and the game refuses to put one on any other tile:
    // CvPlot::setResourceType returns unless the city-state's own call asks (CvPlot.cpp 5659-5675). That call alone and a
    // unique luxury's (CvTraitClasses.cpp 2005) pass it; the map scripts (through Lua's Plot:SetResourceType), a ready-made
    // map (CvWorldBuilderMapLoader.cpp 1065), an ability's first cities (CvCity.cpp 432) and an improvement turning it up
    // (CvPlot.cpp 469) do not; 5CAM's scatter script asks Plot:CanHaveResource, which refuses it everywhere (1919-1922). A city-state passes only luxury and strategic resources to its ally (CvMinorCivAI.cpp 5562).
    id: 'resource.onlyFromCityStates',
    areas: ['resource'],
    columns: ['OnlyMinorCivs', 'ResourceClassType'],
    ext: ['scatterPerCivilization'],
    byOwnType: 'what gives it and whether the maps place it name its own Type',
    check: (view) => {
      const own = view.ownType;
      if (!own || !on(view.get('OnlyMinorCivs'))) return [];
      const field = view.fieldOf('OnlyMinorCivs');
      const out: RuleIssue[] = [];
      const refused = 'the game refuses to put a resource with it on any tile but a mercantile city-state’s';
      if (view.get('ResourceClassType') === BONUS) {
        out.push({
          severity: 'warning',
          field,
          message: `it is a bonus resource with ${box('OnlyMinorCivs')}: only the city-state gets anything from it, since a city-state shares only luxury and strategic resources with its ally, and each city-state that gets it gets no Jewelry or Porcelain. Switch it off and give it another way in.`,
        });
      } else if (view.mode === 'new' && !view.changed('OnlyMinorCivs')) {
        out.push({
          severity: 'warning',
          field,
          message: `it keeps ${box('OnlyMinorCivs')} from ${view.sourceType ? nameOfType(view, view.sourceType) : 'the resource it is based on'}, so it comes only from city-states: each mercantile city-state gets one such resource, picked at random among them, on its first city, and a game may have none. Switch it off if it should come from somewhere else, and give it a way in.`,
        });
      }
      if (view.mode === 'existing' && MAP_PLACED_RESOURCES.has(own) && view.changed('OnlyMinorCivs')) {
        out.push({ severity: 'warning', field, message: `random maps stop placing it: ${refused}, so only mercantile city-states will have it. Switch ${box('OnlyMinorCivs')} off to keep it on the map.` });
      }
      const ways = waysOf(view, own);
      const tileGivers = [...ways.firstCities.map((g) => `${quotedName(g.name)} (its first cities)`), ...(ways.scattered ? [`“${SCATTER_LABEL}”`] : [])];
      if (tileGivers.length > 0) {
        out.push({ severity: 'warning', field, message: `${andList([...new Set(tileGivers)])} would put it on a tile, but ${refused}, so that never happens. Switch ${box('OnlyMinorCivs')} off, or give it another way.` });
      }
      return out;
    },
  },
  {
    // The scatter script puts it only where CvPlot::canHaveResource allows, which refuses a resource of a civilization on
    // every tile (CvPlot.cpp 1924-1927) and one with no ground at all. Only from city-states is the rule above's.
    id: 'resource.scatterFits',
    areas: ['resource'],
    columns: ['CivilizationType', 'Hills', 'Flatlands', 'MinLatitude', 'MaxLatitude'],
    lists: ['Resource_TerrainBooleans', 'Resource_FeatureBooleans', 'Resource_FeatureTerrainBooleans'],
    ext: ['scatterPerCivilization'],
    check: (view) => {
      if (scatterOf(view.component) === undefined || on(view.get('OnlyMinorCivs'))) return [];
      if (set(view.get('CivilizationType'))) {
        return [{ severity: 'warning', field: SCATTER_FIELD, message: `“${SCATTER_LABEL}” puts none on the map: the game keeps a resource with ${box('CivilizationType')} off every tile. Clear that box, or switch this off.` }];
      }
      const why = nowhere(view);
      return why ? [{ severity: 'warning', field: SCATTER_FIELD, message: `“${SCATTER_LABEL}” puts none on the map, because ${why} under Where it appears.` }] : [];
    },
  },
  {
    // CvPlot::doImprovement puts it on a tile whose improvement stands already, through setResourceType (CvPlot.cpp
    // 5659-5720), which never calls changeNumResourceTotal: only building the improvement does (6040-6055).
    id: 'resource.discoveryNotCounted',
    areas: ['resource'],
    lists: [CONNECTS],
    check: (view) =>
      view.rows(CONNECTS).some((r) => num(r.DiscoveryRand) > 0)
        ? [{
            severity: 'warning',
            field: view.fieldOfList(CONNECTS),
            message: `an improvement may turn it up (“${DISCOVERY_LABEL}”), but the game does not count such a copy for the tile’s owner: it gives the tile its own yields, and no happiness, nothing to trade and nothing to build with.${view.mode === 'new' ? ` To give players this resource, use “${SCATTER_LABEL}” under Where it appears.` : ''}`,
          }]
        : [],
  },
];
