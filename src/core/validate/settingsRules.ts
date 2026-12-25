/**
 * Rules from following every box of promotions, improvements, resources, natural wonders and leaders into the game's
 * code: a value that breaks the game, and a box that does nothing until another one is set. Each with the file and line
 * it was read in; written once over the item as it ends (./itemRules.ts), for a new item and a change alike.
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { typeNameOf, viewOfType, type ItemView } from '../itemView';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../schema/tableFields/promotions';
import { NATURAL_WONDERS_OWN_METHOD } from '../schema/tableFields/naturalWonders';
import { columnLabel } from '../schema/tableFields';
import { ruleEndsAs } from './rulePairs';
import { ruleTitleByName } from '../schema/ruleTopics';
import { andList } from '../format';
import { addedRowPlace } from './childRows';
import { isYes as on } from '../yes';
import { num, set } from '../cells';

const ruleValue = (name: string, view: ItemView) => Math.trunc(ruleEndsAs(name, view.project?.components ?? []));

const PREREQ_COLUMNS = ['PromotionPrereq', ...PROMOTION_PREREQ_OR_COLUMNS];

/**
 * The promotions the game goes round when it asks whether a unit can take `own`, or undefined when it comes to an end:
 * `isPromotionValid` (CvGameCoreUtils.cpp 264-420) asks itself about each promotion that one needs, for the unit's type:
 * the one it also needs first, then the "one of these" in order until one is valid. Nothing stops it in a ring.
 */
function promotionRing(own: string, view: ItemView): string[] | undefined {
  const views = new Map<string, ItemView | undefined>();
  const of = (type: string) => {
    if (!views.has(type)) views.set(type, type === own ? view : viewOfType('UnitPromotions', type, view.context));
    return views.get(type);
  };
  const types = (type: string) => new Set((of(type)?.rows('UnitPromotions_UnitCombats') ?? []).map((r) => String(r.UnitCombatType)));
  for (const unitType of types(own)) {
    let ring: string[] | undefined;
    const valid = (type: string, stack: readonly string[]): boolean => {
      const at = stack.indexOf(type);
      if (at >= 0) {
        ring = [...stack.slice(at), type];
        return false;
      }
      if (!types(type).has(unitType)) return false;
      const next = [...stack, type];
      const also = of(type)?.get('PromotionPrereq');
      if (set(also) && !valid(also, next)) return false;
      const some = PROMOTION_PREREQ_OR_COLUMNS.map((c) => of(type)?.get(c)).filter(set);
      if (some.length === 0) return true;
      for (const p of some) {
        if (valid(p, next)) return true;
        if (ring) return false;
      }
      return false;
    };
    valid(own, []);
    if (ring) return ring;
  }
  return undefined;
}

const W = 'Natural_Wonder_Placement';
const wonder = (column: string) => `“${columnLabel(W, column)}”`;
/** Tiles of water its own tile may be, each with the switch that must be off for it to be read. */
const WATER_TILES = [
  ['CoreTileCanBeOcean', 'CoreTileCanBeAnyPlotType'],
  ['CoreTileCanBeShallowWater', 'CoreTileCanBeAnyTerrainType'],
  ['CoreTileCanBeDeepWater', 'CoreTileCanBeAnyTerrainType'],
  ['CoreTileCanBeIce', 'CoreTileCanBeAnyFeatureType'],
  ['CoreTileCanBeAtoll', 'CoreTileCanBeAnyFeatureType'],
] as const;
const FRESH_TILES = [
  ['CoreTileCanBeOasis', 'CoreTileCanBeAnyFeatureType'],
  ['CoreTileCanBeFloodPlains', 'CoreTileCanBeAnyFeatureType'],
] as const;
/** Rules that want water beside it, each with the switch that must be on for it to be read. */
const WATER_BESIDE = [
  ['AdjacentTilesAvoidAnyland', 'AdjacentTilesCareAboutPlotTypes'],
  ['AdjacentTilesRequireOcean', 'AdjacentTilesCareAboutPlotTypes'],
  ['AdjacentTilesRequireShallowWater', 'AdjacentTilesCareAboutTerrainTypes'],
  ['AdjacentTilesRequireIce', 'AdjacentTilesCareAboutFeatureTypes'],
  ['AdjacentTilesRequireAtoll', 'AdjacentTilesCareAboutFeatureTypes'],
] as const;

const SEA = new Set(['TERRAIN_COAST', 'TERRAIN_OCEAN']);

export const SETTINGS_RULES: ItemRule[] = [
  {
    id: 'promotion.ring',
    areas: ['promotion'],
    columns: PREREQ_COLUMNS,
    lists: ['UnitPromotions_UnitCombats'],
    byOwnType: 'a ring is asked of its own Type: a base never needs the copy',
    check: (view) => {
      const own = view.ownType;
      const ring = own ? promotionRing(own, view) : undefined;
      // One that needs itself is the rule promotion.prerequisites'; a ring further on is its own promotions'.
      if (!ring || ring[0] !== own || ring.length < 3) return [];
      // Said on every item of this mod in the ring: each is a place it can be broken.
      const field = PREREQ_COLUMNS.find((c) => view.get(c) === ring[1]) ?? 'PromotionPrereq';
      const names = ring.map((t) => typeNameOf(t, view.context));
      return [
        {
          severity: 'error',
          field: view.fieldOf(field),
          message: `the promotions it needs come back to it (${names.join(' needs ')}). The game would ask the same question without end, and crash as soon as it looks at what a unit of their type can take. Remove ${names[1]} from “${columnLabel('UnitPromotions', field)}”, or change what ${names.length === 3 ? names[1] : 'one of the others'} needs.`,
        },
      ];
    },
  },
  {
    // An attack ends the unit's moves unless it can move after attacking (CvUnitCombat.cpp 489, 1094, 2606, 2864), so
    // there are none left for the next (CvUnit.cpp 15915-15925 only counts the attacks).
    id: 'promotion.extraAttacksNeedMoves',
    areas: ['promotion'],
    columns: ['ExtraAttacks', 'CanMoveAfterAttacking', 'Blitz'],
    check: (view) =>
      num(view.get('ExtraAttacks')) <= 0 || on(view.get('CanMoveAfterAttacking')) || on(view.get('Blitz'))
        ? []
        : [{ severity: 'warning', field: view.fieldOf('CanMoveAfterAttacking'), message: `it gives extra attacks, but a unit’s turn ends with its first attack unless it can move after attacking. Turn on “${columnLabel('UnitPromotions', 'CanMoveAfterAttacking')}”, unless only units that can already do so (Horsemen, Knights, Tanks) take it.` }],
  },
  {
    // CvUnit.cpp 15428-15440 looks for such units only GREAT_GENERAL_RANGE tiles around.
    id: 'promotion.weakenRange',
    areas: ['promotion'],
    columns: ['NearbyEnemyCombatRange'],
    check: (view) => {
      const most = ruleValue('GREAT_GENERAL_RANGE', view);
      const range = num(view.get('NearbyEnemyCombatRange'));
      return range <= most ? [] : [{ severity: 'warning', field: view.fieldOf('NearbyEnemyCombatRange'), message: `“${columnLabel('UnitPromotions', 'NearbyEnemyCombatRange')}” is ${range}, but the game looks no further than ${most} tiles (the rule “${ruleTitleByName('GREAT_GENERAL_RANGE')}”), so it works as ${most}.` }];
    },
  },
  {
    // CvPlot.cpp 7303-7313: read only while the improvement itself gives Culture.
    id: 'improvement.adjacentCultureNeedsCulture',
    areas: ['improvement'],
    columns: ['CultureAdjacentSameType'],
    lists: ['Improvement_Yields'],
    check: (view) =>
      !on(view.get('CultureAdjacentSameType')) || view.rows('Improvement_Yields').some((r) => r.YieldType === 'YIELD_CULTURE' && num(r.Yield) > 0)
        ? []
        : [{ severity: 'warning', field: view.fieldOfList('Improvement_Yields'), message: `“${columnLabel('Improvements', 'CultureAdjacentSameType')}” works only on an improvement that gives culture itself, and this one gives none, so it does nothing. Give it at least 1 Culture, or turn that off.` }],
  },
  {
    // CvPlot.cpp 1989: an improvement's sea or land (Improvements.Water) must match the tile. A new one's follows its
    // terrains (generate/improvement.ts); a change keeps the game's.
    id: 'improvement.terrainOfItsKind',
    areas: ['improvement'],
    lists: ['Improvement_ValidTerrains'],
    check: (view) => {
      if (view.mode !== 'existing') return [];
      const sea = on(view.get('Water'));
      const wrong = (view.ownEdit('Improvement_ValidTerrains')?.added ?? []).filter((r) => SEA.has(String(r.TerrainType)) !== sea);
      return wrong.map((r) => ({
        severity: 'warning' as const,
        field: view.fieldOfList('Improvement_ValidTerrains'),
        row: view.component ? addedRowPlace(view.component, 'Improvement_ValidTerrains', 'TerrainType', String(r.TerrainType)) : undefined,
        message: sea ? 'it is a sea improvement, and the game never lets one be built on land, so this land terrain does nothing. Remove it, or make a new improvement.' : 'it is a land improvement, and the game never lets one be built at sea, so this sea terrain does nothing. Remove it, or make a new improvement on Coast or Ocean.',
      }));
    },
  },
  {
    // CvInfos.cpp 4687-4710: the list has room for NUM_RESOURCE_QUANTITY_TYPES amounts and writes every row with no check.
    id: 'resource.quantityRoom',
    areas: ['resource'],
    lists: ['Resource_QuantityTypes'],
    check: (view) => {
      const room = ruleValue('NUM_RESOURCE_QUANTITY_TYPES', view);
      const rows = view.rows('Resource_QuantityTypes').length;
      return rows <= room ? [] : [{ severity: 'error', field: view.fieldOfList('Resource_QuantityTypes'), message: `it has ${rows} amounts per tile, but the game has room for ${room}: one more is written past the end of its list, which can crash the game as it loads. Remove ${rows - room}.` }];
    },
  },
  {
    // The happiness a luxury gives is its own number (CvPlayer.cpp 11024); a new luxury starts with 4 (itemView.ts resourceKindColumns).
    id: 'resource.luxuryWithoutHappiness',
    areas: ['resource'],
    columns: ['ResourceClassType', 'Happiness'],
    check: (view) =>
      view.mode !== 'existing' || view.get('ResourceClassType') !== 'RESOURCECLASS_LUXURY' || num(view.get('Happiness')) > 0
        ? []
        : [{ severity: 'warning', field: view.fieldOf('Happiness'), message: `it is a luxury now, but it gives no happiness. Set “${columnLabel('Resources', 'Happiness')}”: every luxury of the game gives 4.` }],
  },
  {
    // CvTeam.cpp 6362-6382: a resource that is not strategic never goes out of date for trade.
    id: 'resource.tradeEraNeedsStrategic',
    areas: ['resource'],
    columns: ['AIStopTradingEra', 'ResourceClassType'],
    check: (view) =>
      !set(view.get('AIStopTradingEra')) || !['RESOURCECLASS_BONUS', 'RESOURCECLASS_LUXURY'].includes(String(view.get('ResourceClassType')))
        ? []
        : [{ severity: 'warning', field: view.fieldOf('AIStopTradingEra'), message: `“${columnLabel('Resources', 'AIStopTradingEra')}” is read only for a strategic resource, and this is not one, so it does nothing.` }],
  },
  {
    // AssignStartingPlots.lua 5289-5297: the fresh water and land tests come first and throw the tile out.
    id: 'naturalWonder.tileThrownOut',
    areas: ['naturalWonder'],
    columns: ['LandBased', 'AvoidFreshWater', 'RequireFreshWater', ...new Set([...WATER_TILES, ...FRESH_TILES].flat())],
    check: (view) => {
      if (NATURAL_WONDERS_OWN_METHOD.includes(view.ownType ?? '')) return [];
      const out: RuleIssue[] = [];
      const read = (tiles: readonly (readonly [string, string])[]) => tiles.filter(([col, any]) => on(view.get(col)) && !on(view.get(any))).map(([col]) => col);
      const say = (cols: string[], stop: string) => {
        if (cols.length > 0) out.push({ severity: 'warning', field: view.fieldOf(cols[0]!), message: `${andList(cols.map(wonder))} ${cols.length === 1 ? 'does' : 'do'} nothing while ${wonder(stop)} is on (Basics): the map throws those tiles out first. Switch ${wonder(stop)} off.` });
      };
      if (on(view.get('LandBased'))) say(read(WATER_TILES), 'LandBased');
      if (on(view.get('AvoidFreshWater')) && !on(view.get('RequireFreshWater'))) say(read(FRESH_TILES), 'AvoidFreshWater');
      return out;
    },
  },
  {
    // AssignStartingPlots.lua 5305-5307 (land beside the sea) and 5289-5291 (a tile beside an oasis has fresh water).
    id: 'naturalWonder.waterBesideThrownOut',
    areas: ['naturalWonder'],
    columns: ['LandBased', 'AvoidLandAdjacentToOcean', 'RequireLandAdjacentToOcean', 'AvoidFreshWater', 'RequireFreshWater', 'AdjacentTilesRequireOasis', 'AdjacentTilesRequireGrass', 'RequiredNumberOfAdjacentDeepWater', ...new Set(WATER_BESIDE.flat())],
    check: (view) => {
      if (NATURAL_WONDERS_OWN_METHOD.includes(view.ownType ?? '')) return [];
      const out: RuleIssue[] = [];
      if (on(view.get('LandBased')) && on(view.get('AvoidLandAdjacentToOcean')) && !on(view.get('RequireLandAdjacentToOcean'))) {
        const cols: string[] = WATER_BESIDE.filter(([col, care]) => on(view.get(col)) && on(view.get(care))).map(([col]) => col);
        // The ocean's count is read under the grassland switch (tableFields/naturalWonders.ts aroundNeedsColumn).
        if (on(view.get('AdjacentTilesCareAboutTerrainTypes')) && on(view.get('AdjacentTilesRequireGrass')) && num(view.get('RequiredNumberOfAdjacentDeepWater')) > 0) cols.push('RequiredNumberOfAdjacentDeepWater');
        if (cols.length > 0) out.push({ severity: 'warning', field: view.fieldOf(cols[0]!), message: `${andList(cols.map(wonder))} ${cols.length === 1 ? 'wants' : 'want'} water beside it, but ${wonder('AvoidLandAdjacentToOcean')} is on (Basics) and throws out every tile beside the sea, so a map almost never places it. Switch one off.` });
      }
      if (on(view.get('AvoidFreshWater')) && !on(view.get('RequireFreshWater')) && on(view.get('AdjacentTilesCareAboutFeatureTypes')) && on(view.get('AdjacentTilesRequireOasis'))) {
        out.push({ severity: 'warning', field: view.fieldOf('AdjacentTilesRequireOasis'), message: `${wonder('AdjacentTilesRequireOasis')} wants an oasis beside it, but ${wonder('AvoidFreshWater')} is on (Basics) and throws out every tile beside one, so a map almost never places it. Switch one off.` });
      }
      return out;
    },
  },
];
