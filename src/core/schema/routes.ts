/**
 * The road's and railroad's speeds and traps, for a
 * change to either: the game draws only those two, so a route is never new and
 * its checks stay with the change (validate/validateTweak.ts), as a game
 * project's and a city-state's do. Read in the game's code
 * (docs/reference/game-code/religions-great-works-routes.md, Part 8): a tile's cost is
 * Routes.Movement plus the team's change from Route_TechMovementChanges
 * (CvTeam::processTech, CvUnitMovement::GetCostsForMove), capped by
 * FlatMovement × the unit's moves, and never below 1, a sixtieth of a move
 * (CvUnitMovement::MovementCost, `max(1, …)`, CvUnitMovement.cpp 153).
 * Every speed is said in tiles per move, the box's own units.
 * Browser-safe.
 */

import { componentTypeName } from '../ids';
import { viewOfType, type ItemView } from '../itemView';
import { TECHNOLOGIES } from './civ5data';
import { isNew } from '../types';

interface RouteCheck {
  severity: 'error' | 'warning';
  message: string;
  field: string;
}

/** One move, in the game's units (MOVE_DENOMINATOR). */
const MOVE = 60;

const num = (v: unknown): number | undefined => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

/** A technology's name: this mod's own by the name typed for it, a game one by the game's. */
function techName(view: ItemView, type: string): string {
  const own = (view.project?.components ?? []).find((x) => isNew(x, 'technology') && componentTypeName('technology', x, view.prefix) === type);
  return own ? own.name.trim() || 'Unnamed' : (TECHNOLOGIES.find((t) => t.type === type)?.label ?? type);
}

/** Tiles per move for a cost per tile: the game charges at least 1, so a cost of 1 or less is its cap of 60. */
const tilesFor = (cost: number): number => Math.round((MOVE / Math.max(1, cost)) * 100) / 100;

/** "3 tiles per move", "60 tiles per move (the game's cap)". */
function tilesWords(cost: number): string {
  const tiles = tilesFor(cost);
  return `${tiles} ${tiles === 1 ? 'tile' : 'tiles'} per move${cost <= 1 ? ' (the game’s cap)' : ''}`;
}

/**
 * A route's speed as it ends: its cost per tile (`cost`), each technology's change and the cost with it alone, the
 * lowest the technologies that cut it can take it to (they may be learned in any order, so the cuts alone count), the
 * cost with every one known, and its speed limit (FlatMovement, per move a unit has).
 */
function routeCosts(view: ItemView):
  | { cost: number; lowest: number; all: number; techs: { name: string; change: number }[]; cuts: string[]; flat: number | undefined }
  | undefined {
  const cost = num(view.get('Movement'));
  if (cost === undefined) return undefined;
  const techs = view.rows('Route_TechMovementChanges').map((r) => ({ name: techName(view, String(r.TechType)), change: num(r.MovementChange) ?? 0 }));
  const cuts = techs.filter((t) => t.change < 0);
  return {
    cost,
    lowest: cost + cuts.reduce((n, t) => n + t.change, 0),
    all: cost + techs.reduce((n, t) => n + t.change, 0),
    techs,
    cuts: cuts.map((t) => t.name),
    flat: num(view.get('FlatMovement')),
  };
}

/** A tile's cost, every technology known, for a unit with 2 moves (most land units): the lower of its cost and its speed limit. */
const twoMoveCost = (c: { all: number; flat: number | undefined }) => Math.max(1, Math.min(c.all, c.flat === undefined ? Infinity : c.flat * 2));

/**
 * Its speed in words, and with each technology that changes it, alone and all together: "2 tiles per move; 3 with
 * Machinery." Undefined when its cost is not known.
 */
export function routeSpeedWords(view: ItemView): string | undefined {
  const c = routeCosts(view);
  if (!c) return undefined;
  const parts = [tilesWords(c.cost)];
  for (const t of c.techs) if (t.change !== 0) parts.push(`${tilesWords(c.cost + t.change)} with ${t.name}`);
  const changing = c.techs.filter((t) => t.change !== 0);
  if (changing.length > 1) parts.push(`${tilesWords(c.all)} with all of them`);
  return `Speed: ${parts.join('; ')}.`;
}

/** The two routes the game draws: a change to one is compared with the other. */
const OTHER_ROUTE: Readonly<Record<string, string>> = { ROUTE_ROAD: 'ROUTE_RAILROAD', ROUTE_RAILROAD: 'ROUTE_ROAD' };

/**
 * The checks of a change to the road or railroad, as this mod's changes leave it, said only when the change sets
 * what a check reads (its tiles per move, its speed limit, or the technologies that make it faster).
 */
export function routeChecks(view: ItemView): RouteCheck[] {
  const sets = { movement: view.changed('Movement'), flat: view.changed('FlatMovement'), techs: view.editsList('Route_TechMovementChanges') };
  if (!sets.movement && !sets.flat && !sets.techs) return [];
  const out: RouteCheck[] = [];
  const mine = routeCosts(view);
  if (!mine) return out;
  // At a cost of 1 or less the game charges a sixtieth of a move: 60 tiles per move, its cap (read, not tried: G141).
  if ((sets.movement || sets.techs) && mine.lowest <= 1 && mine.cuts.length > 0) {
    const speeds = routeSpeedWords(view)!.replace(/^Speed: /, '').replace(/\.$/, '');
    out.push({
      severity: 'warning',
      field: sets.movement ? 'Movement' : 'Route_TechMovementChanges',
      message: `once ${mine.cuts.join(' and ')} ${mine.cuts.length === 1 ? 'is' : 'are'} known, it reaches the game’s cap of 60 tiles per move, so units would cross almost any distance on it in one move (${speeds}). Give it fewer tiles per move, or make the technologies under “Technologies that make it faster” take off less.`,
    });
  }
  // The railroad is the faster route: the game ranks it above the road, builds it over roads and puts it on every city
  // tile. Compared for a unit with 2 moves, every technology known (the game's: road 3 tiles per move, railroad 5).
  const other = view.ownType ? OTHER_ROUTE[view.ownType] : undefined;
  const otherView = other ? viewOfType('Routes', other, view.context) : undefined;
  const theirs = otherView ? routeCosts(otherView) : undefined;
  if (theirs) {
    const [road, rail] = view.ownType === 'ROUTE_ROAD' ? [mine, theirs] : [theirs, mine];
    if (twoMoveCost(road) <= twoMoveCost(rail)) {
      out.push({
        severity: 'warning',
        field: sets.movement ? 'Movement' : sets.flat ? 'FlatMovement' : 'Route_TechMovementChanges',
        message: `with every technology known, a unit with 2 moves would cross ${tilesWords(twoMoveCost(road))} on a road and ${tilesWords(twoMoveCost(rail))} on a railroad: roads would be as fast as railroads or faster, so railroads, which cost more upkeep, would be worth building only for the production they give cities joined to the capital.`,
      });
    }
  }
  return out;
}
