/**
 * The encyclopedia's Game Concepts as data: its 25 sections, the four advisors, the game's own
 * pages in table order and their names in words, and the pickers over them. Kept apart from ./concepts.ts (the rules,
 * which read this mod's items in the order they are written) so the list and box specs can read it without a cycle.
 * Every claim is from docs/reference/game-code/encyclopedia-and-screens.md. Pure data, browser-safe.
 */

import { BASE_MAIN } from './baseRows.generated';
import { baseRow } from './baseRows';
import type { ColumnChoices } from './tableFields/types';

export const CONCEPTS_TABLE = 'Concepts';
export const RELATED_TABLE = 'Concepts_RelatedConcept';

/** One of the encyclopedia's 25 sections of Game Concepts, in its order (CivilopediaScreen.lua 241-265). */
interface ConceptSection {
  /** The value of `CivilopediaHeaderType`. */
  header: string;
  /** Its words, as the encyclopedia heads it (TXT_KEY_GAME_CONCEPT_SECTION_<n>), said here in 5CAM's own words. */
  label: string;
}

/** The only values the encyclopedia lists a page under (encyclopedia-and-screens.md K9): any other and the page is never listed. */
export const CONCEPT_SECTIONS: readonly ConceptSection[] = [
  { header: 'HEADER_CITIES', label: 'Cities' },
  { header: 'HEADER_COMBAT', label: 'Combat rules' },
  { header: 'HEADER_TERRAIN', label: 'Terrain and features' },
  { header: 'HEADER_RESOURCES', label: 'Resources' },
  { header: 'HEADER_IMPROVEMENTS', label: 'Building improvements' },
  { header: 'HEADER_CITYGROWTH', label: 'Food and city growth' },
  { header: 'HEADER_TECHNOLOGY', label: 'Technology' },
  { header: 'HEADER_CULTURE', label: 'Culture' },
  { header: 'HEADER_DIPLOMACY', label: 'Diplomacy' },
  { header: 'HEADER_HAPPINESS', label: 'Happiness' },
  { header: 'HEADER_FOW', label: 'Fog of war' },
  { header: 'HEADER_POLICIES', label: 'Social policies' },
  { header: 'HEADER_GOLD', label: 'Gold and the economy' },
  { header: 'HEADER_ADVISORS', label: 'Advisors' },
  { header: 'HEADER_PEOPLE', label: 'Great People and specialists' },
  { header: 'HEADER_CITYSTATE', label: 'City-states' },
  { header: 'HEADER_MOVEMENT', label: 'Unit movement' },
  { header: 'HEADER_AIRCOMBAT', label: 'Air combat rules' },
  { header: 'HEADER_RUBARB', label: 'Ruins and barbarians' },
  { header: 'HEADER_UNITS', label: 'Units' },
  { header: 'HEADER_VICTORY', label: 'Victory' },
  { header: 'HEADER_ESPIONAGE', label: 'Espionage' },
  { header: 'HEADER_RELIGION', label: 'Religion' },
  { header: 'HEADER_TRADE', label: 'Trade' },
  { header: 'HEADER_WORLDCONGRESS', label: 'World Congress' },
];

export const SECTION_BY_HEADER = new Map(CONCEPT_SECTIONS.map((s) => [s.header, s]));

/** A section's words, or undefined for a value that is not one of the 25. */
export function sectionLabel(header: unknown): string | undefined {
  return typeof header === 'string' ? SECTION_BY_HEADER.get(header)?.label : undefined;
}

/** Who answers in the advisor's window (AdvisorInfoPopup.lua 85-102): only these four; any other stops that window (K7). */
export const CONCEPT_ADVISORS: readonly { value: string; label: string }[] = [
  { value: 'ECONOMIC', label: 'Economic advisor' },
  { value: 'MILITARY', label: 'Military advisor' },
  { value: 'FOREIGN', label: 'Foreign affairs advisor' },
  { value: 'SCIENCE', label: 'Science advisor' },
];

/** The game's pages, in table order (the order the encyclopedia gathers them): the base rows' order, which is the IDs'. */
export const GAME_PAGES: readonly string[] = Object.keys(BASE_MAIN[CONCEPTS_TABLE]?.rows ?? {});
const GAME_PAGE_SET = new Set(GAME_PAGES);

/** Whether `type` is one of the game's pages. */
export const isGamePage = (type: string): boolean => GAME_PAGE_SET.has(type);

/** Topics several pages share, by how their game names begin: the page's own words follow a colon ("Buildings: palace"). */
const TOPICS: readonly (readonly [prefix: string, words: string])[] = [
  ['SPECIALISTS_AND_GREAT_PEOPLE_GREAT_PEOPLE', 'Great People'],
  ['SPECIALISTS_AND_GREAT_PEOPLE_SPECIALISTS', 'Specialists'],
  ['CITY_STATE_INFLUENCE_LEVELS', 'City-state influence'],
  ['CITY_STATE_INFLUENCE', 'City-state influence'],
  ['CITY_STATE_TYPES', 'City-states'],
  ['CITY_STATE', 'City-states'],
  ['CITY', 'City'],
  ['COMBAT', 'Combat'],
  ['TERRAIN_FEATURES', 'Features'],
  ['TERRAIN_FEATURE', 'Features'],
  ['TERRAIN_RIVERS', 'Rivers'],
  ['TERRAIN', 'Terrain'],
  ['RESOURCES', 'Resources'],
  ['WORKERS_IMPROVEMENTS', 'Improvements'],
  ['WORKERS_ROADS', 'Roads'],
  ['WORKERS', 'Workers'],
  ['FOOD_AND_CITY_GROWTH', 'Food and city growth'],
  ['TECHNOLOGY', 'Technology'],
  ['VICTORY', 'Victory'],
  ['CULTURE', 'Culture'],
  ['DIPLOMACY', 'Diplomacy'],
  ['HAPPINESS', 'Happiness'],
  ['FOG_OF_WAR', 'Fog of war'],
  ['SOCIAL_POLICY_BRANCH', 'Policy branch'],
  ['SOCIAL_POLICY', 'Social policies'],
  ['GOLD', 'Gold'],
  ['ADVISORS', 'Advisors'],
  ['MOVEMENT', 'Movement'],
  ['SCORE', 'Score'],
  ['AIR_POWER_BASES', 'Air bases'],
  ['AIR_POWER', 'Air power'],
  ['BUILDINGS', 'Buildings'],
  ['ANCIENT_RUINS_BENEFITS', 'Ancient ruins'],
  ['ANCIENT_RUINS', 'Ancient ruins'],
  ['BARBARIANS', 'Barbarians'],
  ['UNITS', 'Units'],
  ['ESPIONAGE', 'Espionage'],
  ['RELIGION', 'Religion'],
  ['GREAT_ADMIRAL', 'Great Admiral'],
  ['GREAT_PROPHET', 'Great Prophet'],
  ['TRADE', 'Trade routes'],
  ['CONGRESS', 'World Congress'],
];
/** Pages whose game name is misspelt, runs words together or says too little: their own words (after the topic), by hand. */
const PAGE_WORDS: Readonly<Record<string, string>> = {
  CITY_COMBATUNITS: 'combat units',
  CITY_PURCHASEITEM: 'buying something',
  CITY_WORKINGLAND: 'working the land',
  CITY_ASSIGNINGCITIZENS: 'assigning citizens',
  CITY_IMPROVINGLAND: 'improving the land',
  CITY_SPECIALISTS_NOTWORKTILE: 'specialists work no tile',
  CITY_INDESTRUCTABLE: 'cities that cannot be destroyed',
  WORKERS_CLEARINGLAND: 'clearing land',
  WORKERS_CLEARINGLAND_TIME: 'time to clear land',
  WORKERS_WORKBOATS: 'work boats',
  VICTORY_VICTORY: 'how to win',
  VICTORY_VICTORY_DOMINATION: 'domination',
  VICTORY_VICTORY_SCIENCE: 'science',
  VICTORY_VICTORY_CULTURAL: 'culture',
  VICTORY_VICTORY_DIPLOMATIC: 'diplomacy',
  CULTURE_VICTORY: 'the cultural victory',
  CULTURE_ARCH: 'archaeology',
  CULTURE_ANTIQUITY: 'antiquity sites',
  HAPPINESS_HAPPINESS_LEVELS: 'levels',
  HAPPINESS_UNHAHPPY: 'unhappy',
  ADVISORS_TURNINGOFF: 'turning them off',
  FOG_OF_WAR_STATE_FOG_OF_WAR: 'the fog itself',
  FOOD_AND_CITY_GROWTH_GROWTH: 'how a city grows',
  FOOD_AND_CITY_GROWTH_GROWTH_BUCKET: 'the food a city stores',
  BARBARIANS_THE_END: 'when they end',
  AIR_POWER_BASES_NAVAL_UNIT_MISSLE_CRUISER: 'ships, Missile Cruiser',
  AIR_POWER_BASES_NAVAL_UNIT_CARRIER: 'ships, Carrier',
  AIR_POWER_BASES_NAVAL_UNIT_NUCLEAR_SUBMARINE: 'ships, Nuclear Submarine',
  AIR_POWER_BASES_NAVAL_UNIT: 'ships',
  GREAT_ADMIRAL_ABILITY2: 'second ability',
  CITY_STATE_TYPES: 'kinds',
  CITY_STATE_INFLUENCE_LEVELS: 'levels',
  ANCIENT_RUINS_BENEFITS: 'what they give',
  ESPIONAGE_CANT_STEAL_ANYMORE: 'nothing left to steal',
  ESPIONAGE_COUNTER_INTEL: 'guarding against spies',
  ESPIONAGE_MORE: 'more spies',
  RELIGION_CITY_STATE_SPREAD_RELIGION: 'spreading it to city-states',
  TRADE_CARGO: 'cargo ships',
  CONGRESS_UN: 'the United Nations',
  SPECIALISTS_AND_GREAT_PEOPLE_GREAT_PEOPLE_ART_CREATEGW: 'an artist creates a Great Work',
  SPECIALISTS_AND_GREAT_PEOPLE_GREAT_PEOPLE_WRITER_CREATEGW: 'a writer creates a Great Work',
  SPECIALISTS_AND_GREAT_PEOPLE_GREAT_PEOPLE_MUSICIAN_CREATEGW: 'a musician creates a Great Work',
  SPECIALISTS_AND_GREAT_PEOPLE_GREAT_PEOPLE_MOVING_GREAT_PEOPLE: 'moving them',
};
/** Names of the game's own in a page's words keep their capitals. */
const NAMES = /\b(?:great (?:artist|engineer|merchant|scientist|general|admiral|prophet|writer|musician|people|works?|firewall)|tradition|liberty|honor|piety|patronage|commerce|rationalism|freedom|order|autocracy|aesthetics|exploration)\b/g;
const capitals = (s: string) => s.replace(/\b\p{Ll}/gu, (ch) => ch.toUpperCase());

/** A game page named in words, from its game name: its topic, then what of it ("Food and city growth: settlers"), or its words alone ("Where to found cities"). */
export function gamePageLabel(type: string): string {
  const name = type.replace(/^CONCEPT_/, '');
  const topic = TOPICS.find(([prefix]) => name === prefix || name.startsWith(`${prefix}_`));
  const rest = topic ? name.slice(topic[0].length + 1) : name;
  const plain = rest.toLowerCase().split('_').filter(Boolean).join(' ').replace(/\bcity states?\b/g, (s) => s.replace(' ', '-'));
  const words = PAGE_WORDS[name] ?? plain.replace(NAMES, (s) => (/^great /.test(s) || topic?.[0] === 'SOCIAL_POLICY_BRANCH' ? capitals(s) : s));
  if (!topic) return words.charAt(0).toUpperCase() + words.slice(1);
  return words ? `${topic[1]}: ${words}` : topic[1];
}

/** The game pages named by hand (tests check each is a game page). */
export const HAND_NAMED_PAGES: readonly string[] = Object.keys(PAGE_WORDS).map((name) => `CONCEPT_${name}`);

/** The game's value of a column of one of its pages. */
export const gameConceptValue = (type: string, column: string): string | undefined => {
  const v = baseRow(CONCEPTS_TABLE, type)?.[column];
  return v === undefined || v === null || v === '' ? undefined : String(v);
};

/** The game's pages of each section, in table order. */
function gamePagesIn(header: string): string[] {
  return GAME_PAGES.filter((t) => gameConceptValue(t, 'CivilopediaHeaderType') === header);
}

/** The section choices: the 25, in the encyclopedia's order. */
export const SECTION_CHOICES: ColumnChoices = {
  ownRule: true,
  get options() {
    return CONCEPT_SECTIONS.map((s) => ({ value: s.header, label: s.label }));
  },
};

/** The advisor choices. */
export const ADVISOR_CHOICES: ColumnChoices = { options: [...CONCEPT_ADVISORS], ownRule: true };

/** Every game page by section, in the encyclopedia's order of sections; this mod's own pages are offered too (`own`). */
export const PAGE_CHOICES: ColumnChoices = {
  get groups() {
    return CONCEPT_SECTIONS.map((s) => ({ label: s.label, options: gamePagesIn(s.header).map((t) => ({ value: t, label: gamePageLabel(t) })) }));
  },
  own: ['concept'],
};

