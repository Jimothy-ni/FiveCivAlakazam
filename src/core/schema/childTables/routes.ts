/**
 * The road's and railroad's lists, keyed by RouteType:
 * the technologies that make it faster (Route_TechMovementChanges), the extra
 * yield of every tile that has it (Route_Yields) and the resource each tile uses
 * (Route_ResourceQuantityRequirements). Only a change to the game's road or
 * railroad (change area 'route') edits them: the game draws no third route, so
 * 5CAM makes none. How the game applies each is in
 * docs/reference/game-code/religions-great-works-routes.md, Part 8 (CvRouteInfo,
 * CvUnitMovement::GetCostsForMove, CvTeam::processTech, CvPlot::calculateYield,
 * CvPlot::setRouteType).
 */

import { signedNumber } from '../../format';
import type { CitedValue } from '../tableFields/types';
import { RESOURCES, TECHS, YIELDS } from '../tableFields/choices';
import { DB_RESOURCES, DB_ROUTES } from '../civ5db.generated';
import type { ChildTableSpecPatch } from './types';


export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Route_TechMovementChanges',
    parent: 'RouteType',
    kinds: ['tweak'],
    key: ['TechType'],
    role: 'effect',
    add: 'Add a technology',
    label: 'Technologies that make it faster',
    hint: 'In sixtieths of a move; negative is faster. A road tile costs 30, and Machinery takes off 10.\nOne move is 60, so Machinery makes a road tile cost 20: 3 tiles a move instead of 2. It counts for the whole team that learns the technology, and a number above 0 makes it slower. The changes of several technologies add up, and they do not change the speed limit for every unit. The speed with each technology, in tiles per move, is in “What this mod does”.',
    columns: [
      { column: 'TechType', label: 'Technology', kind: 'ref', ref: TECHS, refTable: 'Technologies' },
      { column: 'MovementChange', label: 'Cost change (60 is one move)', kind: 'number', required: true },
    ],
    describe: (row, value) => {
      const n = Number(row.MovementChange ?? 0);
      return `${value('TechType')}: each tile costs ${Math.abs(n)} sixtieths of a move ${n < 0 ? 'less' : 'more'}`;
    },
    rowWarning: (row, item) => {
      const n = Number(row.MovementChange ?? 0);
      if (n === 0) return 'a change of 0 does nothing. Give it a number, or remove the entry.';
      // The technology tree shows every row as a speed-up (TechButtonInclude.lua 173-181, TXT_KEY_FASTER_MOVEMENT).
      const name = DB_ROUTES.find((r) => r.type === item.ownType)?.label ?? 'it';
      return n > 0 ? `it makes the ${name.toLowerCase()} slower, but the game’s technology tree still shows it under the technology as “Faster movement on ${name}”.` : undefined;
    },
  },
  {
    table: 'Route_Yields',
    parent: 'RouteType',
    kinds: ['tweak'],
    key: ['YieldType'],
    role: 'effect',
    present: 'yieldGrid',
    add: 'Add a yield',
    label: 'Extra yield on every tile with it',
    hint: 'For every tile that has it, and every city’s own tile.\nThe tile may be owned or not, worked or not, but not pillaged. A city’s own tile always has the best road or railroad its owner can build. A tile’s yield shows it, but nothing says where it comes from, and the worker’s preview of a build leaves it out. The game’s road and railroad give none.',
    columns: [
      { column: 'YieldType', label: 'Yield', kind: 'ref', ref: YIELDS },
      { column: 'Yield', label: 'Amount', kind: 'number' },
    ],
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on each tile`,
  },
  {
    table: 'Route_ResourceQuantityRequirements',
    parent: 'RouteType',
    kinds: ['tweak'],
    key: ['ResourceType'],
    role: 'effect',
    add: 'Add a resource',
    label: 'Resource used for each tile',
    hint: 'Each tile inside your borders uses up this many. Use a strategic resource, such as Iron.\nA worker building it holds them while it works. The game does not stop a worker who lacks the resource, so a player can end up short. The game’s road and railroad use none.',
    columns: [
      { column: 'ResourceType', label: 'Resource', kind: 'ref', ref: RESOURCES, refTable: 'Resources' },
      { column: 'Cost', label: 'How many', kind: 'number', min: 1, required: true },
    ],
    describe: (row, value) => `Uses ${Number(row.Cost ?? 0)} ${value('ResourceType')} for each tile`,
    // Units and buildings use only strategic resources; the game counts any resource used here the same way, untried.
    rowWarning: (row, item) => {
      const type = String(row.ResourceType ?? '');
      // ResourceUsage 1 is strategic, as the game asks it (0 bonus, 2 luxury).
      const usage = type ? item.viewOf('Resources', type)?.get('ResourceUsage') : undefined;
      return usage !== undefined && usage !== null && Number(usage) !== 1
        ? `${DB_RESOURCES.find((r) => r.type === type)?.label ?? type} is not a strategic resource: what the game does with a luxury or bonus resource used up this way (its happiness, its trades) is not tried in a game yet. Use a strategic resource such as Iron or Coal.`
        : undefined;
    },
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Route_TechMovementChanges', type: 'ROUTE_ROAD', column: 'MovementChange', value: -10, where: { TechType: 'TECH_MACHINERY' }, hint: 'child:Route_TechMovementChanges', shown: 'takes off 10' },
  { table: 'Routes', type: 'ROUTE_ROAD', column: 'Movement', value: 30, hint: 'child:Route_TechMovementChanges' },
  { table: 'Route_Yields', type: 'ROUTE_ROAD', column: 'Yield', value: 0, where: { YieldType: 'YIELD_FOOD' } },
  // The road's and railroad's boxes (tableFields/changeOnly.ts, Routes): tiles are 60 ÷ the cost.
  { table: 'Routes', type: 'ROUTE_ROAD', column: 'Movement', value: 30 },
  { table: 'Routes', type: 'ROUTE_RAILROAD', column: 'Movement', value: 20 },
  { table: 'Routes', type: 'ROUTE_ROAD', column: 'FlatMovement', value: 30 },
  { table: 'Routes', type: 'ROUTE_RAILROAD', column: 'FlatMovement', value: 6 },
  { table: 'Routes', type: 'ROUTE_ROAD', column: 'GoldMaintenance', value: 1 },
  { table: 'Routes', type: 'ROUTE_RAILROAD', column: 'GoldMaintenance', value: 2 },
  { table: 'Routes', type: 'ROUTE_ROAD', column: 'AdvancedStartCost', value: 12 },
  { table: 'Routes', type: 'ROUTE_RAILROAD', column: 'AdvancedStartCost', value: 18 },
];
