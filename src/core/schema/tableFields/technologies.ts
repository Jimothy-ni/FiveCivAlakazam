/**
 * The Technologies table's friendly fields: every column not in `featured`, placed in a group.
 * Four tabs (Basics, What it unlocks, Text and art, More settings).
 *
 * Also the facts about the base tech tree the editor, the factory and validation
 * share: each era's columns and costs, which square a base technology holds, a
 * free square for a new technology, and the discovery speech of each base technology.
 */

import { RARELY_USED, TAB_NAMES, WORDS } from '../../vocabulary';
import { ENDS_GAME_WORDS } from '../victoryCongressWords';
import { DB_TECHNOLOGIES } from '../civ5db.generated';
import { ERAS as ERA_LIST, TECHNOLOGIES } from '../civ5data';
import type { CitedValue, ColumnChoices, TableFields } from './types';
import { ADVANCED_START_WHY, RESEARCH_LIMIT_WHY } from '../gameLimits';
import { n, f, pick, yes } from './build';
import { ERAS, GIVEN_UNIT_CLASSES } from './choices';

const UNTESTED = 'Its effect in Brave New World: not tried in a game yet.';

/** What one base era spans on the tree: its columns and its technologies' costs. */
interface EraTechSpan {
  era: string;
  label: string;
  minX: number;
  maxX: number;
  minCost: number;
  maxCost: number;
  /** The middle of the cost range, rounded to 5 (50 from 1000 up): what a new technology of the era costs by default. */
  midCost: number;
}

/** Every base era's span, in era order. */
export const ERA_TECH_SPANS: EraTechSpan[] = ERA_LIST.map((e) => {
  const techs = DB_TECHNOLOGIES.filter((t) => t.era === e.type);
  const xs = techs.map((t) => t.gridX);
  const costs = techs.map((t) => t.cost);
  const minCost = Math.min(...costs);
  const maxCost = Math.max(...costs);
  const mid = (minCost + maxCost) / 2;
  const step = mid < 1000 ? 5 : 50;
  return { era: e.type, label: e.label, minX: Math.min(...xs), maxX: Math.max(...xs), minCost, maxCost, midCost: Math.round(mid / step) * step };
});

/** The span of a base era, or undefined for an era this mod adds. */
export function eraTechSpan(era: string): EraTechSpan | undefined {
  return ERA_TECH_SPANS.find((s) => s.era === era);
}

/** The first column after the base tree, where a new era's technologies go. */
export const FIRST_FREE_COLUMN = Math.max(...DB_TECHNOLOGIES.map((t) => t.gridX)) + 1;
/** The last row the base tree uses. */
export const LAST_TREE_ROW = Math.max(...DB_TECHNOLOGIES.map((t) => t.gridY));

const TECH_LABEL = new Map(TECHNOLOGIES.map((t) => [t.type, t.label]));
/** A base technology's name in words. */
export function techLabel(type: string): string {
  return TECH_LABEL.get(type) ?? type;
}

/** The base technology on a square of the tree, if any. */
function baseTechAt(gridX: number, gridY: number): string | undefined {
  return TECHNOLOGIES.find((t) => t.gridX === gridX && t.gridY === gridY)?.type;
}

/** "x,y" of a square. */
export const squareKey = (gridX: number, gridY: number) => `${gridX},${gridY}`;

/**
 * A free square for a new technology of `era`, and the base technology to its
 * left to require: the era's last column (so a technology of the era's first
 * column can come before it), the free row nearest the middle of the tree.
 * `taken` holds the squares this mod's technologies use, and those its changes
 * move the game's to; a square a change moved one off is not offered. An era this
 * mod adds goes in the first column after the base tree (18), needing the last
 * base technology before it. `after` is the last column of what it already
 * requires: a square to the right of it comes first, so no line runs backwards.
 */
export function freeTechSpot(era: string, taken: ReadonlySet<string> = new Set(), after = -1): { gridX: number; gridY: number; prereq: string | undefined } {
  const span = eraTechSpan(era);
  const columns = span ? [span.maxX, ...Array.from({ length: span.maxX - span.minX }, (_, i) => span.maxX - 1 - i)] : [FIRST_FREE_COLUMN, FIRST_FREE_COLUMN + 1, FIRST_FREE_COLUMN + 2];
  const middle = LAST_TREE_ROW / 2;
  const rows = Array.from({ length: LAST_TREE_ROW + 1 }, (_, i) => i).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b);
  for (const x of [...columns.filter((c) => c > after), ...columns.filter((c) => c <= after)]) {
    for (const y of rows) {
      if (baseTechAt(x, y) || taken.has(squareKey(x, y))) continue;
      // The nearest base technology one column to the left.
      const left = TECHNOLOGIES.filter((t) => t.gridX === x - 1).sort((a, b) => Math.abs(a.gridY - y) - Math.abs(b.gridY - y))[0];
      const fallback = TECHNOLOGIES.filter((t) => t.gridX < x).sort((a, b) => b.gridX - a.gridX || Math.abs(a.gridY - y) - Math.abs(b.gridY - y))[0];
      return { gridX: x, gridY: y, prereq: (left ?? fallback)?.type };
    }
  }
  return { gridX: columns[0]!, gridY: 0, prereq: undefined };
}

/**
 * A base technology's discovery speech: AudioIntro and AudioIntroHeader. Every
 * base technology uses AS2D_<Type> and AS2D_HEADING_<Type> except these three,
 * whose names are spelt otherwise in the game's sound list (checked against
 * the CSVs by tests/technology-editor.test.tsx).
 */
const SPEECH_EXCEPTIONS: Record<string, { AudioIntro: string; AudioIntroHeader: string }> = {
  TECH_BALLISTICS: { AudioIntro: 'AS2D_TECH_BALLISTICS_EXPANSION', AudioIntroHeader: 'AS2D_HEADING_TECH_BALLISTICS' },
  TECH_PENICILIN: { AudioIntro: 'AS2D_TECH_PENICLLIN', AudioIntroHeader: 'AS2D_HEADING_TECH_PENICLLIN' },
  TECH_ADVANCED_BALLISTICS: { AudioIntro: 'AS2D_TECH_ADVANCED_BALLASTICS', AudioIntroHeader: 'AS2D_HEADING_TECH_ADVANCED_BALLASTICS' },
};
export function techSpeech(type: string): { AudioIntro: string; AudioIntroHeader: string } {
  return SPEECH_EXCEPTIONS[type] ?? { AudioIntro: `AS2D_${type}`, AudioIntroHeader: `AS2D_HEADING_${type}` };
}
/** Every technology's speech by the technology's name; a mod's own recording by the name of its sound. */
const speechChoices = (column: 'AudioIntro' | 'AudioIntroHeader'): ColumnChoices => ({
  options: TECHNOLOGIES.map((t) => ({ value: techSpeech(t.type)[column], label: t.label })),
  typed: 'Or type a sound’s name',
  emptyKeeps: 'its own',
});
/** The base technology whose speech these columns hold, if any. */
export function speechOf(audioIntro: unknown): string | undefined {
  return typeof audioIntro === 'string' ? TECHNOLOGIES.find((t) => techSpeech(t.type).AudioIntro === audioIntro)?.type : undefined;
}

/** "Ancient 20–55, Classical 85–175, …": the base costs by era, for the cost hint. */
const ERA_COST_WORDS = ERA_TECH_SPANS.map((s) => `${s.label} ${s.minCost}–${s.maxCost}`).join(', ');
/** "Ancient 0–2", "Classical 3–4", …: the base columns by era, for the column hint. */
const ERA_COLUMNS = ERA_TECH_SPANS.map((s) => `${s.label} ${s.minX}–${s.maxX}`);

/** "Units can cross water": the two columns behind it, and its choices besides neither. */
export const WATER_COLUMNS = ['AllowsEmbarking', 'EmbarkedAllWaterPassage'] as const;
export const WATER_CHOICES = [
  { value: 'coast', label: 'Along the coast (like Optics)', columns: { AllowsEmbarking: 1 } },
  { value: 'ocean', label: 'Across ocean (like Astronomy)', columns: { EmbarkedAllWaterPassage: 1 } },
] as const;

/** The editor's tab ids, in order. */
export const TECH_TABS = { basics: 'basics', unlocks: 'unlocks', text: 'text', more: 'rare' } as const;

export const TECHNOLOGIES_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Help', 'Civilopedia', 'Quote', 'Cost', 'Era', 'GridX', 'GridY', 'IconAtlas', 'PortraitIndex'],
  // The technology editor's own box, and a change's.
  words: {
    numbers: [
      { ...n('Cost', 'Science cost', `Science needed to research it, on Standard speed.\nBase costs by era: ${ERA_COST_WORDS}. To keep a technology out of reach, use “Removed from the tree” instead of a huge cost.`, 1), max: 50000, limitWhy: RESEARCH_LIMIT_WHY },
      // Its square in the tree (the editor's grid boxes, which keep the tree's columns and rows).
      n('GridX', 'Column in the tree', `${ERA_COLUMNS[0]} up to ${ERA_COLUMNS.at(-1)}. For a new era, ${FIRST_FREE_COLUMN} or more.\nThe others are ${ERA_COLUMNS.slice(1, -1).join(', ')}.`, 0),
      n('GridY', 'Row in the tree', `0 is the top row, ${LAST_TREE_ROW} the bottom.`, 0),
    ],
    texts: [pick('Era', 'Era', 'Which era the technology belongs to.\nResearching it moves you into that era. Pick the era first: the cost and column suggestions follow it.', ERAS)],
  },
  hidden: [
    // docs/reference/game-code/other-settings.md, "Settings outside the guided editors".
    { column: 'ScenarioTechButton', reason: /* TechButtonInclude.lua 406-429 */ 'Only the game’s scenarios use it, to show one of four special buttons in the tree. Every technology of the game has -1 (none).' },
    { column: 'MapCentering', reason: /* CvTeam.cpp 5988; 3045-3055 */ 'Never seen: it sets a mark on the team that nothing on screen reads, and no technology of the game sets it.' },
    // Read for an Advanced Start (CvPlayer.cpp 20605), which never happens (gameLimits.ts).
    { column: 'AdvancedStartCost', reason: `Its price in an Advanced Start game. ${ADVANCED_START_WHY}`, label: 'Advanced Start price' },
  ],
  tabs: [
    { id: TECH_TABS.basics, label: TAB_NAMES.basics },
    { id: TECH_TABS.unlocks, label: 'What it unlocks' },
    { id: TECH_TABS.text, label: TAB_NAMES.text },
    { id: TECH_TABS.more, label: TAB_NAMES.more },
  ],
  groups: [
    {
      id: 'sea',
      label: 'Movement and the sea',
      tab: TECH_TABS.unlocks,
      fold: 'open',
      numbers: [n('EmbarkedMoveChange', 'Extra moves at sea for embarked units', 'Added to the moves of units while they are on water. Steam Power and Astronomy give 1.')],
      flags: [
        f('AllowsEmbarking', 'Units can cross water along the coast', 'Land units can move onto coastal water. Optics sets this.'),
        f('EmbarkedAllWaterPassage', 'Units can cross ocean', 'Units on water can enter deep ocean. Astronomy sets this.'),
        f('BridgeBuilding', 'Roads can cross rivers without a penalty', 'Units stop losing moves when a road crosses a river. Engineering sets this.'),
      ],
      flagsHeading: 'Movement',
    },
    {
      id: 'trade',
      label: 'Trade and diplomacy',
      tab: TECH_TABS.unlocks,
      fold: 'open',
      numbers: [
        n('InternationalTradeRoutesChange', 'Extra trade routes', 'Trade-route slots added to the empire. 8 technologies of the game give 1, such as Animal Husbandry and Sailing.'),
        n('InfluenceSpreadModifier', 'Tourism spread (%)', 'Percent added to your tourism against other civilizations. The Internet gives 100.'),
        n('ExtraVotesPerDiplomat', 'Extra World Congress votes per diplomat', 'Votes added for each of your spies posted as a diplomat. Globalization gives 1.'),
      ],
      flags: [
        f('AllowEmbassyTradingAllowed', 'Embassies can be exchanged', 'Writing sets this.'),
        f('OpenBordersTradingAllowed', 'Open borders can be agreed', 'Civil Service sets this.'),
        f('DefensivePactTradingAllowed', 'Defensive pacts can be signed', 'Chivalry sets this.'),
        f('ResearchAgreementTradingAllowed', 'Research agreements can be signed', 'Education sets this.'),
        f('AllowsWorldCongress', 'Founds the World Congress', 'The first civilization to research it and meet everyone founds the World Congress. Printing Press sets this.'),
      ],
      flagsHeading: 'Deals it allows',
    },
    {
      id: 'empire',
      label: 'Empire bonuses',
      tab: TECH_TABS.unlocks,
      flags: [
        f('TriggersArchaeologicalSites', 'Places the dig sites', 'The first civilization to learn it makes the game place dig sites. Archaeology has this; seeing them takes it too.'),
        f('MapVisible', 'Reveals the whole map when researched', 'Satellites sets this.'),
      ],
    },
    {
      id: 'first',
      label: 'Rewards for discovering it first',
      tab: TECH_TABS.unlocks,
      numbers: [n('FirstFreeTechs', 'Free technologies for the first civilization to research it', 'Empty or 0: none. No technology of the game uses this.', 0)],
      texts: [pick('FirstFreeUnitClass', 'Free unit for the first civilization to research it', 'Appears in its capital, if it has one. A Settler never comes.\nThe game has a slip there. No technology of the game uses this.', GIVEN_UNIT_CLASSES, 'None')],
    },
    {
      id: 'speech',
      label: 'Discovery speech',
      tab: TECH_TABS.text,
      intro: 'The narration played when research finishes. Every technology of the game has its own.',
      texts: [
        pick('AudioIntro', 'Discovery speech', 'The spoken quote of the technology you pick.', speechChoices('AudioIntro'), 'None: silent'),
        pick('AudioIntroHeader', 'Discovery speech heading', 'Played with the quote. Pick the same technology for both.', speechChoices('AudioIntroHeader'), 'None: silent'),
      ],
    },
    {
      id: 'rules',
      label: 'Game rules',
      tab: TECH_TABS.more,
      flags: [
        f('GoodyTech', 'Ancient ruins can give it', 'Only the 12 Ancient-era technologies say Yes, so ruins never hand out a late technology.'),
        f('Repeat', 'Can be researched again and again', 'Only Future Tech. Each research gives score.'),
        f('EndsGame', 'Researching it ends the game', `Works only with a victory “Won by victory points”. Without one, it muddles the game’s end.\nWith one, ${ENDS_GAME_WORDS}. No technology of the game has it.`),
        f('Disable', 'Removed from the tree', 'No one can research it. No technology of the game sets this.'),
      ],
    },
    {
      id: 'rare',
      label: RARELY_USED,
      tab: TECH_TABS.more,
      intro: 'No technology of the game sets these, but for “Can be traded”, which every one has.',
      numbers: [
        n('FeatureProductionModifier', 'Production from clearing forests and jungle (%)', 'Percent added to the production a chopped forest or jungle gives.'),
        n('WorkerSpeedModifier', 'Workers build faster (%)', 'Percent added to how fast Workers build.'),
        n('UnitFortificationModifier', 'Defence of fortified units (%)', 'Only whole hundreds count: 100 doubles the bonus, below 0 takes it away.\nIt is the bonus a fortified unit gets. That 1 to 99 do nothing is a slip in the game.'),
        n('UnitBaseHealModifier', 'Units heal faster (%)', 'Only whole hundreds count: 100 doubles it, anything below 0 stops ordinary healing.\n1 to 99 do nothing, a slip in the game. -200 or less makes units lose health instead.'),
        // CvTechClasses.cpp 90-91: stored, the getters are never called.
        { ...n('AIWeight', `Extra research priority for computer players ${WORDS.noEffectTag}`, `The game stores this number and never uses it. What works: the list “${WORDS.aiWants}”.`), noEffect: 'the game stores it and never uses it' },
        { ...n('AITradeModifier', `Computer players’ asking price when trading it ${WORDS.noEffectTag}`, 'The game stores this number and never uses it: Brave New World has no trading of technologies.'), noEffect: 'Brave New World has no trading of technologies' },
      ],
      flags: [
        yes('ExtraWaterSeeFrom', 'Units on water look out from higher', 'Units on water see as if from one step higher, as on a hill, so less blocks their view. They see no further out.'),
        f('WaterWork', 'Cities can work water tiles', UNTESTED),
        f('AllowsDefensiveEmbarking', 'Units on water can defend themselves', `An old flag. ${UNTESTED}`),
        f('AllowsBarbarianBoats', 'Barbarians get boats', UNTESTED),
        f('Trade', 'Can be traded', `Every technology of the game says Yes. ${UNTESTED}`),
        f('TechTrading', 'Technologies can be traded', UNTESTED),
        f('MapTrading', 'Maps can be traded', UNTESTED),
        f('GoldTrading', 'Gold per turn can be traded', UNTESTED),
        f('TradeAgreementTradingAllowed', 'Trade agreements can be signed', UNTESTED),
        f('PermanentAllianceTradingAllowed', 'Permanent alliances can be formed', UNTESTED),
      ],
    },
  ],
};

/** Base values the hints above and the technology editor cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Technologies', type: 'TECH_STEAM_POWER', column: 'EmbarkedMoveChange', value: 1 },
  { table: 'Technologies', type: 'TECH_ASTRONOMY', column: 'EmbarkedMoveChange', value: 1 },
  { table: 'Technologies', type: 'TECH_OPTICS', column: 'AllowsEmbarking', value: 1 },
  { table: 'Technologies', type: 'TECH_ASTRONOMY', column: 'EmbarkedAllWaterPassage', value: 1 },
  { table: 'Technologies', type: 'TECH_ENGINEERING', column: 'BridgeBuilding', value: 1 },
  { table: 'Technologies', type: 'TECH_ANIMAL_HUSBANDRY', column: 'InternationalTradeRoutesChange', value: 1 },
  { table: 'Technologies', type: 'TECH_SAILING', column: 'InternationalTradeRoutesChange', value: 1 },
  { table: 'Technologies', type: 'TECH_INTERNET', column: 'InfluenceSpreadModifier', value: 100 },
  { table: 'Technologies', type: 'TECH_GLOBALIZATION', column: 'ExtraVotesPerDiplomat', value: 1 },
  { table: 'Technologies', type: 'TECH_WRITING', column: 'AllowEmbassyTradingAllowed', value: 1 },
  { table: 'Technologies', type: 'TECH_CIVIL_SERVICE', column: 'OpenBordersTradingAllowed', value: 1 },
  { table: 'Technologies', type: 'TECH_CHIVALRY', column: 'DefensivePactTradingAllowed', value: 1 },
  { table: 'Technologies', type: 'TECH_EDUCATION', column: 'ResearchAgreementTradingAllowed', value: 1 },
  { table: 'Technologies', type: 'TECH_PRINTING_PRESS', column: 'AllowsWorldCongress', value: 1 },
  { table: 'Technologies', type: 'TECH_ARCHAEOLOGY', column: 'TriggersArchaeologicalSites', value: 1 },
  { table: 'Technologies', type: 'TECH_SATELLITES', column: 'MapVisible', value: 1 },
  { table: 'Technologies', type: 'TECH_FUTURE_TECH', column: 'Repeat', value: 1 },
  { table: 'Technologies', type: 'TECH_AGRICULTURE', column: 'GoodyTech', value: 1 },
  { table: 'Technologies', type: 'TECH_BRONZE_WORKING', column: 'GoodyTech', value: 1 },
  // The Requires hint: "Gunpowder requires Physics and Steel".
  { table: 'Technology_PrereqTechs', type: 'TECH_GUNPOWDER', column: 'PrereqTech', value: 'TECH_PHYSICS' },
  { table: 'Technology_PrereqTechs', type: 'TECH_GUNPOWDER', column: 'PrereqTech', value: 'TECH_STEEL' },
  { table: 'Technologies', type: 'TECH_AGRICULTURE', column: 'AudioIntro', value: 'AS2D_TECH_AGRICULTURE' },
  { table: 'Technologies', type: 'TECH_AGRICULTURE', column: 'AudioIntroHeader', value: 'AS2D_HEADING_TECH_AGRICULTURE' },
];
