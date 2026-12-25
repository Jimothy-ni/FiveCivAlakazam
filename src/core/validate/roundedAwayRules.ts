/**
 * Numbers the game rounds down to nothing: a small percentage more of a resource, and a small faith price. Written once
 * over the item as it ends (./itemRules.ts), for a new item and a change alike. The game code each reads is cited with it.
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { oncePerPass, typeNameOf, viewOfType, type ItemView } from '../itemView';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { childTableSpec } from '../schema/childTables';
import { listWords } from '../schema/listWords';
import { columnLabel } from '../schema/tableFields';
import { eraRank } from '../schema/worldCongress';
import { orList } from '../format';
import { addedRowPlace } from './childRows';
import { rowsOf } from './numberRules';
import { ruleEndsAs } from './rulePairs';
import { isYes as on } from '../yes';
import { num, numOrBlank, set } from '../cells';

/* ---------------- More of a resource ---------------- */

/**
 * What a tile of each strategic resource holds on the game's random maps with Resources on Standard: a small deposit, then a large
 * one (AssignStartingPlots.lua, Expansion2: 9702 and 9690). Sparse gives 1 to 5, Abundant 3 to 10 (9691-9696, 9703-9708).
 */
const TILE_HOLDS: Readonly<Record<string, readonly [number, number]>> = {
  RESOURCE_IRON: [2, 6],
  RESOURCE_HORSE: [2, 4],
  RESOURCE_COAL: [3, 7],
  RESOURCE_OIL: [3, 7],
  RESOURCE_ALUMINUM: [3, 8],
  RESOURCE_URANIUM: [2, 4],
};
/** Of all of them, for a percentage that counts for every strategic resource. */
const ANY_STRATEGIC: readonly [number, number] = [Math.min(...Object.values(TILE_HOLDS).map((a) => a[0])), Math.max(...Object.values(TILE_HOLDS).map((a) => a[1]))];

/** The least and the most a tile of a resource holds: a mod's own by its “Amount per tile” (CvMap.cpp 1169-1192), 1 with none; a game luxury or bonus resource is placed 1 to a tile. */
function tileHolds(view: ItemView, resource: string): readonly [number, number] {
  const game = TILE_HOLDS[resource];
  if (game) return game;
  if (BASE_MAIN.Resources?.rows[resource]) return [1, 1];
  const amounts = (viewOfType('Resources', resource, view.context)?.rows('Resource_QuantityTypes') ?? []).map((r) => num(r.Quantity)).filter((n) => n > 0);
  return amounts.length > 0 ? [Math.min(...amounts), Math.max(...amounts)] : [1, 1];
}

/** The least percentage that adds 1 to a tile of `amount`: the game cuts off amount × (100 + percent) / 100. */
export const leastPercentFor = (amount: number): number => Math.ceil(100 / amount);

/** Past this a percentage is most likely a mistake: 1000 is eleven times as much. */
const MOST_PERCENT = 1000;

interface MoreList {
  table: string;
  key: string;
  percent: string;
  /** What a row counts for ("Iron"), and what a tile of it holds. */
  of: (view: ItemView, key: string) => { what: string; holds: readonly [number, number]; tile: string };
  /** Below 0 the game takes some away; without this it reads only a number above 0. */
  takesAway?: true;
}
const MORE_LISTS: readonly MoreList[] = [
  {
    // CvPlot.cpp 5757-5762.
    table: 'Trait_Terrains', key: 'TerrainType', percent: 'StrategicResourceQuantityModifier', takesAway: true,
    of: (view, key) => ({ what: `strategic resources on ${typeNameOf(key, view.context)}`, holds: ANY_STRATEGIC, tile: `usually holds ${ANY_STRATEGIC[0]} to ${ANY_STRATEGIC[1]}` }),
  },
  {
    // CvPlot.cpp 5776-5781: asked only when it is above 0.
    table: 'Trait_ResourceQuantityModifiers', key: 'ResourceType', percent: 'ResourceQuantityModifier',
    of: (view, key) => {
      const holds = tileHolds(view, key);
      return { what: typeNameOf(key, view.context), holds, tile: `usually holds ${holds[0] === holds[1] ? holds[0] : `${holds[0]} to ${holds[1]}`}` };
    },
  },
];

/** What is wrong with a percentage, in words, or undefined. */
function percentProblem(list: MoreList, percent: number, { what, holds: [small, large], tile }: ReturnType<MoreList['of']>): string | undefined {
  if (percent < 0) return list.takesAway ? undefined : `${percent}% ${what} does nothing: the game takes only a number above 0 here.`;
  if (percent > MOST_PERCENT) return `${percent}% more ${what} is unusual: 100 doubles it.`;
  const forSmall = leastPercentFor(small);
  if (percent >= forSmall) return undefined;
  const forLarge = leastPercentFor(large);
  const why = `a tile ${tile}, and the game rounds down`;
  if (percent >= forLarge) return `${percent}% more ${what} adds nothing to the smaller tiles: ${why}. ${forSmall} adds 1 to a tile of ${small}; 100 doubles them all.`;
  if (forSmall === 100) return `${percent}% more ${what} adds nothing: ${why}. 100 doubles it.`;
  return `${percent}% more ${what} adds nothing: ${why}. ${small === large ? '' : `${forLarge} adds 1 to a tile of ${large}, `}${forSmall} adds 1 to a tile of ${small}, 100 doubles it.`;
}

/* ---------------- A price in faith ---------------- */

/** Great People follow a price of their own (CvCity.cpp 4538-4627); their Faith cost is never read. */
const GREAT_PERSON = 'SPECIALUNIT_PEOPLE';

interface FaithTerms {
  /** The rule “Round gold purchase prices down to a multiple of”, which rounds faith prices too. */
  roundTo: number;
  /** The percentage of each era it can be bought in. */
  eras: number[];
  /** Each game speed's percentage, and its name. */
  speeds: { percent: number; name: string }[];
}

/**
 * The price the game asks of a player: × the era's percentage, × the speed's, each cut off, then down to the multiple
 * (CvCity.cpp 4633-4636, 4650-4651, 4678-4680 for a unit; 4728-4740, 4747-4749 for a building). Policies, beliefs and a
 * computer player's difficulty lower it further; they are not counted here.
 */
export function faithPrice(cost: number, era: number, speed: number, roundTo: number): number {
  const price = Math.trunc((Math.trunc((cost * era) / 100) * speed) / 100);
  return Math.trunc(price / roundTo) * roundTo;
}

const rankOf = (view: ItemView, era: unknown) => eraRank(String(era ?? ''), view.project, view.prefix) ?? 0;

/** The mod's eras, speeds and multiple: worked out once a pass, not for every unit and building. */
const wholeGame = oncePerPass((view) => ({
  roundTo: Math.max(1, Math.trunc(ruleEndsAs('GOLD_PURCHASE_VISIBLE_DIVISOR', view.project?.components ?? []))),
  eras: rowsOf(view, 'era', 'Eras').map((e) => ({ rank: rankOf(view, e.ownType), percent: num(e.get('FaithCostMultiplier')) })),
  speeds: rowsOf(view, 'gameSpeed', 'GameSpeeds').map((s) => ({ name: typeNameOf(s.ownType ?? '', view.context), TrainPercent: num(s.get('TrainPercent')), ConstructPercent: num(s.get('ConstructPercent')) })),
}));

/** What multiplies the item's price, as this mod leaves it. Its technology's era is the first it can be bought in, where the game asks for the technology (CvCity.cpp 12326-12364, 12371-12404). */
function faithTerms(view: ItemView): FaithTerms {
  const [speedColumn, asksForTech] = view.table === 'Units' ? (['TrainPercent', 'RequiresFaithPurchaseEnabled'] as const) : (['ConstructPercent', 'UnlockedByBelief'] as const);
  const game = wholeGame(view);
  const tech = view.get('PrereqTech');
  const first = set(tech) && on(view.get(asksForTech)) ? rankOf(view, viewOfType('Technologies', tech, view.context)?.get('Era')) : 0;
  return {
    roundTo: game.roundTo,
    eras: game.eras.filter((e) => e.rank >= first).map((e) => e.percent),
    speeds: game.speeds.map((s) => ({ percent: s[speedColumn], name: s.name })),
  };
}

function faithPriceIssue(view: ItemView): RuleIssue[] {
  const cost = num(view.get('FaithCost'));
  if (cost <= 0 || (view.table === 'Units' && view.get('Special') === GREAT_PERSON)) return [];
  const { roundTo, eras, speeds } = faithTerms(view);
  const free = (price: number, era: number, speed: number) => faithPrice(price, era, speed, roundTo) < 1;
  const at = speeds.filter((s) => eras.some((e) => free(cost, e, s.percent)));
  if (at.length === 0) return [];
  const later = eras.some((e) => at.every((s) => !free(cost, e, s.percent)));
  // The least price that is never 0: worked out, as a mod can change every number of the sum. None is when a percentage is 0.
  const lowest = Math.min(...eras) * Math.min(...speeds.map((s) => s.percent));
  let enough = lowest > 0 ? Math.max(cost, Math.floor((roundTo * 10000) / lowest)) : undefined;
  while (enough !== undefined && speeds.some((s) => eras.some((e) => free(enough!, e, s.percent)))) enough++;
  return [
    {
      severity: 'warning',
      field: view.fieldOf('FaithCost'),
      message:
        `“${columnLabel(view.table!, 'FaithCost')}” is ${cost}, and the game rounds a price in faith down to a multiple of ${roundTo}. In a game at ${orList(at.map((s) => s.name))} speed it comes to 0${later ? ' until a later era' : ''}, and what costs 0 cannot be bought.` +
        (enough === undefined ? '' : ` Type ${enough.toLocaleString('en-US')} or more.`),
    },
  ];
}

export const ROUNDED_AWAY_RULES: ItemRule[] = [
  {
    id: 'trait.moreOfAResource',
    areas: ['civilization', 'trait'],
    lists: MORE_LISTS.map((l) => l.table),
    check: (view) =>
      MORE_LISTS.flatMap((list) =>
        view.rows(list.table).flatMap((row): RuleIssue[] => {
          const key = row[list.key];
          const percent = numOrBlank(row[list.percent]);
          // A row with 0 is said to do nothing already (./childRows.ts givesNothing).
          if (!set(key) || !percent) return [];
          const problem = percentProblem(list, percent, list.of(view, key));
          if (!problem) return [];
          const spec = childTableSpec(list.table)!;
          return [
            {
              severity: 'warning',
              field: view.fieldOfList(list.table),
              row: view.component ? addedRowPlace(view.component, list.table, list.key, key) : undefined,
              message: `${view.component ? listWords(view.component, spec).label : spec.label}: ${problem}`,
            },
          ];
        })
      ),
  },
  {
    // CvCity.cpp 12312-12316, 12431-12432: a price under 1 is refused.
    id: 'faithPriceRoundedAway',
    areas: ['unit', 'building'],
    columns: ['FaithCost'],
    check: faithPriceIssue,
  },
];
