/**
 * Numbers the game takes and cannot count with: a research cost past its whole numbers, a range it walks tile by tile, an
 * amount it gives one at a time. Written once over the item as it ends (./itemRules.ts), for a new item and a change
 * alike. The game code each reads is cited with it; the box limits of single columns are in the table fields.
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { gameRowView, itemView, oncePerPass, typeNameOf, type ItemView } from '../itemView';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { columnBoxLimits, columnLabel, columnWords, shownNumber, type ColumnNumberSpec } from '../schema/tableFields';
import { childTableSpec } from '../schema/childTables';
import { GAME_INT_MAX } from '../schema/tableFields/types';
import { isNew, type NewKind, type TweakTarget } from '../types';
import { num } from '../cells';

/** Whether the box itself refuses the number, which is then said with the box's own limit: a second limit would only contradict it. */
const boxRefuses = (table: string, column: string, value: number): boolean => {
  const { min, max } = columnBoxLimits(table, column);
  const words = columnWords(table, column);
  const shown = words?.box === 'number' ? shownNumber(words.spec as ColumnNumberSpec, value) : value;
  return shown === undefined || (min !== undefined && shown < min) || (max !== undefined && shown > max);
};
const count = (n: number) => n.toLocaleString('en-US');

/* ---------------- Research ---------------- */

/** The percentages a technology's cost is multiplied by, with the area and table each is a row of. */
const PERCENTS = [
  { area: 'handicap', table: 'HandicapInfos' },
  { area: 'worldSize', table: 'Worlds' },
  { area: 'gameSpeed', table: 'GameSpeeds' },
  { area: 'era', table: 'Eras' },
] as const;
type PercentArea = (typeof PERCENTS)[number]['area'];

/** The cities of a large empire, which a player may reach: past it the sum is only warned about when it fails. */
export const MANY_CITIES = 30;

interface Factor {
  value: number;
  /** The row in words: "Huge", "your technology Alchemy". */
  name: string;
}
interface ResearchFactors {
  cost: Factor;
  percent: Record<PercentArea, Factor>;
  /** Each map size: its percentage, and what each city adds. */
  worlds: { value: number; perCity: number; name: string }[];
}

/** Every row of a table as this mod leaves it: the game's, then this mod's own. */
export function rowsOf(view: ItemView, area: TweakTarget, table: string): ItemView[] {
  const own = (view.project?.components ?? []).filter((c) => isNew(c, area as NewKind)).map((c) => itemView(c, view.context));
  return [...Object.keys(BASE_MAIN[table]?.rows ?? {}).map((type) => gameRowView(area, type, view.context)), ...own];
}
const nameOf = (v: ItemView) => typeNameOf(v.ownType ?? '', v.context);
const largest = (rows: ItemView[], column: string): Factor =>
  rows.reduce<Factor>((best, v) => (num(v.get(column)) > best.value ? { value: num(v.get(column)), name: nameOf(v) } : best), { value: 0, name: '' });

const factors = oncePerPass((view): ResearchFactors => {
  const percent = Object.fromEntries(PERCENTS.map((p) => [p.area, largest(rowsOf(view, p.area, p.table), 'ResearchPercent')])) as Record<PercentArea, Factor>;
  return {
    cost: largest(rowsOf(view, 'technology', 'Technologies'), 'Cost'),
    percent,
    worlds: rowsOf(view, 'worldSize', 'Worlds').map((v) => ({ value: num(v.get('ResearchPercent')), perCity: Math.trunc(num(v.get('NumCitiesTechCostMod'))), name: nameOf(v) })),
  };
});

/**
 * The largest number the game reaches for a technology's cost, in a team of one with `cities` cities (CvTechClasses.cpp
 * 2032-2050, then 1430-1439 and 1954-1961): the cost with every percentage, × 10000, and that / 100 × (100 + the map
 * size's percent for each city × the cities).
 */
export function researchSum(cost: number, percents: readonly number[], perCity: number, cities: number): number {
  const team = percents.reduce((c, p) => Math.trunc((c * p) / 100), cost);
  return Math.max(team * 10000, team * 100 * (100 + perCity * cities));
}

/** The largest whole number up to `from` that `fits`, or 0. */
function largestThatFits(from: number, fits: (n: number) => boolean): number {
  let low = 0;
  let high = from;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** The game's own largest value of each number a mod can raise: an item at or under it is not what broke the sum. */
const GAME_MOST: Readonly<Record<string, number>> = { technology: 9500, handicap: 100, worldSize: 130, gameSpeed: 300, era: 100, perCity: 5 };

function researchIssues(view: ItemView): RuleIssue[] {
  const f = factors(view);
  const p = f.percent;
  const others = (skip: PercentArea) => PERCENTS.filter((x) => x.area !== skip && x.area !== 'worldSize').map((x) => p[x.area].value);
  const judge = (column: string, own: number, most: number, sum: (value: number, cities: number) => number, where: string): RuleIssue[] => {
    if (own <= most || boxRefuses(view.table!, column, own)) return [];
    const breaks = (cities: number) => sum(own, cities) > GAME_INT_MAX;
    if (!breaks(MANY_CITIES)) return [];
    const certain = breaks(1);
    const best = largestThatFits(own, (n) => sum(n, MANY_CITIES) <= GAME_INT_MAX);
    const cities = certain ? 1 : largestThatFits(MANY_CITIES, (n) => !breaks(n)) + 1;
    return [
      {
        severity: certain ? 'error' : 'warning',
        field: view.fieldOf(column),
        message:
          `“${columnLabel(view.table!, column)}” is ${count(own)}. ${where}, the game’s sum for a technology’s cost ${certain ? 'then passes' : `passes, from ${cities} cities,`} the largest number it can hold, ` +
          `so the technology is learned at once and the ones after it too. Type ${count(best)} or less${best <= most ? ', or lower the other numbers of that sum' : ''}.`,
      },
    ];
  };
  const worst = (cost: number, percents: readonly number[], cities: number) => Math.max(0, ...f.worlds.map((w) => researchSum(cost, [...percents, w.value], w.perCity, cities)));
  const slow = `${p.gameSpeed.name} speed`;
  if (view.area === 'technology') {
    return judge('Cost', num(view.get('Cost')), GAME_MOST.technology!, (n, c) => worst(n, [...others('worldSize')], c), `In a game at ${slow} on the map size that makes it dearest`);
  }
  if (view.area === 'worldSize') {
    const perCity = Math.trunc(num(view.get('NumCitiesTechCostMod')));
    const own = num(view.get('ResearchPercent'));
    return [
      ...judge('ResearchPercent', own, GAME_MOST.worldSize!, (n, c) => researchSum(f.cost.value, [...others('worldSize'), n], perCity, c), `In a game at ${slow}, for ${f.cost.name}`),
      ...judge('NumCitiesTechCostMod', perCity, GAME_MOST.perCity!, (n, c) => researchSum(f.cost.value, [...others('worldSize'), own], n, c), `In a game at ${slow}, for ${f.cost.name}`),
    ];
  }
  const area = view.area as PercentArea;
  return judge('ResearchPercent', num(view.get('ResearchPercent')), GAME_MOST[area]!, (n, c) => worst(f.cost.value, [...others(area), n], c), `On the map size that makes it dearest, for ${f.cost.name}`);
}

/* ---------------- Tiles ---------------- */

/** Wider than any map of the game (Terra.lua 43 and Tilted_Axis.lua 73, Huge: 152 by 96): a longer range reaches nothing more. */
export const MOST_TILES = 200;
/**
 * Columns the game walks a square of tiles by, (2 × the number + 1) wide, on the map or off it: 100000 is 40 billion
 * steps, each time. An ancient ruin's three and an ability's have the limit on their boxes (tableFields/goodyHuts.ts,
 * traits.ts NearbyImprovementBonusRange).
 */
export const TILE_RANGES: Readonly<Record<string, { table: string; columns: readonly string[] }>> = {
  // CvDangerPlots.cpp 129-141 (moves and range, every unit every turn); CvHomelandAI.cpp 2263-2272; CvUnit.cpp 18390 (sight).
  unit: { table: 'Units', columns: ['Moves', 'Range', 'BaseSightRange'] },
  // The same three, added to by a promotion.
  promotion: { table: 'UnitPromotions', columns: ['MovesChange', 'RangeChange', 'VisibilityChange', 'EmbarkExtraVisibility'] },
  // MapGenerator.lua 635-640, for every tile of a new map.
  improvement: { table: 'Improvements', columns: ['GoodyRange'] },
  // WorldBuilderRandomItems.lua 180, 223.
  resource: { table: 'Resources', columns: ['GroupRange'] },
};
const TILE_COLUMNS = [...new Set(Object.values(TILE_RANGES).flatMap((t) => t.columns))];

/* ---------------- One at a time ---------------- */

/** More of anything than a game has room for: past it the game is busy for minutes, or for good. */
export const MOST_AT_ONCE = 1000;
/** Amounts the game gives in a loop, one by one, by area: columns, and lists with their amount. */
export const ONE_BY_ONE: Readonly<Record<string, { table: string; columns: readonly string[]; lists?: Readonly<Record<string, string>> }>> = {
  // CvPlayer.cpp 8099-8166 (free Great People and technologies of a computer player, spies); CvCity.cpp 5744 (units), 7172 (citizens).
  building: { table: 'Buildings', columns: ['FreeGreatPeople', 'FreeTechs', 'ExtraSpies', 'GlobalPopulationChange'], lists: { Building_FreeUnits: 'NumUnits' } },
  // CvPlayer.cpp 21274 (units), 24183 (Great People), CvCity.cpp 410 (citizens of a new city).
  policy: { table: 'Policies', columns: ['NumFreeGreatPeople', 'NumFreeTechs', 'NewCityExtraPopulation'], lists: { Policy_FreeUnitClasses: 'Count' } },
  // CvPlayer.cpp 5922.
  goodyHut: { table: 'GoodyHuts', columns: ['Population'] },
  // CvPlayer.cpp 6564-6574: a new city's extra tiles, each searched for.
  trait: { table: 'Traits', columns: ['ExtraFoundedCityTerritoryClaimRange'] },
  civilization: { table: 'Traits', columns: ['ExtraFoundedCityTerritoryClaimRange'] }, // a new civilization's own ability
};

const overLimit = (view: ItemView, spec: { table: string; columns: readonly string[] } | undefined, most: number, why: string): RuleIssue[] =>
  (spec?.columns ?? [])
    .map((c) => ({ c, value: num(view.value(spec!.table, c)) }))
    .filter(({ c, value }) => value > most && !boxRefuses(spec!.table, c, value))
    .map(({ c, value }) => ({
      severity: 'error' as const,
      field: view.fieldOf(c, spec!.table),
      message: `“${columnLabel(spec!.table, c)}” is ${count(value)}. ${why} Type ${count(most)} or less.`,
    }));

export const NUMBER_RULES: ItemRule[] = [
  {
    id: 'numbers.researchCost',
    areas: ['technology', ...PERCENTS.map((p) => p.area)],
    columns: ['Cost', 'ResearchPercent', 'NumCitiesTechCostMod'],
    byOwnType: 'the sum takes the largest of every row the mod leaves, so the row before the change says nothing of it',
    check: researchIssues,
  },
  {
    id: 'numbers.tileRange',
    areas: Object.keys(TILE_RANGES),
    columns: TILE_COLUMNS,
    check: (view) => overLimit(view, TILE_RANGES[view.area], MOST_TILES, 'The game looks at every tile that near, on the map or off it, so a huge number makes it hang. No map of the game is wider than 152 tiles.'),
  },
  {
    id: 'numbers.oneByOne',
    areas: Object.keys(ONE_BY_ONE),
    columns: [...new Set(Object.values(ONE_BY_ONE).flatMap((t) => t.columns))],
    lists: Object.values(ONE_BY_ONE).flatMap((t) => Object.keys(t.lists ?? {})),
    check: (view) => {
      const spec = ONE_BY_ONE[view.area];
      if (!spec) return [];
      const why = 'The game gives them one at a time, so a huge number makes it hang.';
      return [
        ...overLimit(view, spec, MOST_AT_ONCE, why),
        ...Object.entries(spec.lists ?? {}).flatMap(([table, column]) =>
          view.rows(table).filter((r) => num(r[column]) > MOST_AT_ONCE).slice(0, 1).map((r) => ({
            severity: 'error' as const,
            field: view.fieldOfList(table),
            message: `“${childTableSpec(table)?.label ?? table}” gives ${count(num(r[column]))} of one kind. ${why} Type ${count(MOST_AT_ONCE)} or less.`,
          }))
        ),
      ];
    },
  },
  {
    // CvTreasury.cpp 131-134: gold is kept in hundredths; CvPlayer.cpp 5889 adds the product.
    id: 'numbers.goodyGold',
    areas: ['goodyHut'],
    columns: ['Gold', 'NumGoldRandRolls', 'GoldRandAmount'],
    check: (view) => {
      const gold = num(view.get('Gold')) + num(view.get('NumGoldRandRolls')) * Math.max(0, num(view.get('GoldRandAmount')) - 1);
      const most = Math.trunc(GAME_INT_MAX / 200);
      return gold > most
        ? [{ severity: 'error', field: view.fieldOf('Gold'), message: `it can give ${count(gold)} gold, more than the game can count in a treasury, so the player could end up below 0. Keep the most it can give at ${count(most)} or less.` }]
        : [];
    },
  },
];
