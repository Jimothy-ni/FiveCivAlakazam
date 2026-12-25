import { OPTION_WORDS } from './schema/ruleWords';

/** The choices' words are the one word source's (ruleWords.ts); the stored values are their keys. */
const directions = OPTION_WORDS.direction as Record<'outgoing' | 'incoming' | 'both', string>;
const partners = OPTION_WORDS.partner as Record<'foreign' | 'major' | 'minor' | 'friend' | 'friendlyOrMinor' | 'otherTeam', string>;
const measures = OPTION_WORDS.measure as Record<'cities' | 'routes' | 'gold', string>;

// Omitted options retain the original format 13 trade behaviour.
export type TradeRule = {
  kind: 'trade'; target: string; scope: 'city' | 'empire'; cap: number;
  direction?: keyof typeof directions;
  partner?: keyof typeof partners;
  measure?: keyof typeof measures;
  goldPerCopy?: number;
};

export type ConnectionRule = { kind: 'connection'; target: string } & (
  | { connectionMode: 'city'; excludeBlockaded: boolean }
  | { connectionMode: 'income'; incomePercent: number; cap: number }
);

export function validTradeOptions(r: Record<string, unknown>) {
  const option = (v: unknown, options: object) => v === undefined || (typeof v === 'string' && Object.hasOwn(options, v));
  return option(r.direction, directions) && option(r.partner, partners) && option(r.measure, measures)
    && (r.goldPerCopy === undefined || (typeof r.goldPerCopy === 'number' && Number.isFinite(r.goldPerCopy)));
}

export function describeTrade(r: TradeRule | ConnectionRule, one: string) {
  if (r.kind === 'connection') {
    return r.connectionMode === 'city'
      ? `Each city connected to the capital, but not the capital itself, gets ${one}${r.excludeBlockaded ? ' unless it is blockaded' : ''}.`
      : `The capital gets ${one} for each 1 Gold in ${r.incomePercent}% of what you earn each turn from city connections, up to ${r.cap}.`;
  }
  const gold = r.goldPerCopy ?? 1;
  const own = r.scope === 'city';
  const basis = r.measure === 'gold' ? `${gold} Gold a turn you earn from ${own ? 'its' : 'these'} routes together`
    : r.measure === 'routes' ? `route${own ? ' it has' : ''}` : `different city ${own ? 'it trades' : 'you trade'} with`;
  const partner = partners[r.partner ?? 'foreign'];
  return `${directions[r.direction ?? 'outgoing']} routes with ${partner.charAt(0).toLowerCase()}${partner.slice(1)}: ${own ? 'each of your cities with such a route' : 'the capital'} gets ${one} for every ${basis}, up to ${r.cap}.`;
}
