/**
 * The game rules of an ancient ruin reward and of where a new map places a natural wonder,
 * written once over the item as it ends (./itemRules.ts): a new reward and a change to a game reward alike, and the
 * game's 17 natural wonders. Every rule is read in the game's code or map scripts
 * (docs/reference/game-code/ruins-victories-congress.md Parts B and C).
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { gameRowView, viewOfType, type ItemView } from '../itemView';
import { columnLabel } from '../schema/tableFields';
import { GOODY_AMOUNT_SHOWN, GOODY_SHARED_TEXT, GOODY_SKIPS_WORDS, GOODY_TEXT_KIND } from '../schema/tableFields/goodyHuts';
import { GOODIES } from '../schema/childTables/handicaps';
import { aroundNeedsColumn, aroundRowColumns, NATURAL_WONDER_AROUND_GROUPS, NATURAL_WONDERS_OWN_METHOD, NATURAL_WONDER_CORE_GROUPS, NATURAL_WONDER_EITHER_OR } from '../schema/tableFields/naturalWonders';

/** The terrains its own tile may be (the core tile's terrain choices). */
const TERRAINS = ['Grass', 'Plains', 'Desert', 'Tundra', 'Snow', 'ShallowWater', 'DeepWater'];
import { helpTextOf, type ChildRowKey } from '../types';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { childTableSpec, sameChildKey } from '../schema/childTables';
import { listWords } from '../schema/listWords';
import { describeOtherSideRow, otherSideRows, rowsBothWays } from '../schema/sharedLists';
import { drawnRowPlace } from './childRows';
import { yes } from '../schema/fixedLists';
import { andList, quotedName } from '../format';
import { num, set } from '../cells';

// On as the game (and the map script's GameInfo booleans) read it: any value but 0.
const on = yes;

const G = 'GoodyHuts';
const W = 'Natural_Wonder_Placement';

/** The three embarkation promotions, in the order the game hands them out (CvPlayer::GetEmbarkationPromotion). */
const EMBARK = [
  { type: 'PROMOTION_EMBARKATION', words: 'Embarkation' },
  { type: 'PROMOTION_DEFENSIVE_EMBARKATION', words: 'Embarkation with Defence' },
  { type: 'PROMOTION_ALLWATER_EMBARKATION', words: 'Embarkation with Ocean Movement' },
];

const goodyLabel = (type: string) => GOODIES.find((g) => g.value === type)?.label ?? type;

/** The most its random gold adds: each roll gives 0 up to one less than the amount. */
export const randomGold = (v: ItemView) => Math.max(0, num(v.get('NumGoldRandRolls'))) * Math.max(0, num(v.get('GoldRandAmount')) - 1);
/** Each kind of reward a reward can give: its columns, its words, and whether an item ends giving it. */
const FAMILIES: { columns: readonly string[]; words: string; gives: (v: ItemView) => boolean }[] = [
  { columns: ['Gold', 'NumGoldRandRolls', 'GoldRandAmount'], words: 'gold', gives: (v) => num(v.get('Gold')) !== 0 || randomGold(v) > 0 },
  { columns: ['Culture'], words: 'culture', gives: (v) => num(v.get('Culture')) > 0 },
  { columns: ['Faith'], words: 'faith', gives: (v) => num(v.get('Faith')) > 0 },
  { columns: ['Population'], words: 'population', gives: (v) => num(v.get('Population')) > 0 },
  { columns: ['PantheonFaith'], words: 'faith for a pantheon', gives: (v) => on(v.get('PantheonFaith')) },
  { columns: ['ProphetPercent'], words: 'faith towards a Great Prophet', gives: (v) => num(v.get('ProphetPercent')) > 0 },
  { columns: ['MapRange', 'MapOffset', 'MapProb'], words: 'a map', gives: (v) => num(v.get('MapRange')) > 0 },
  { columns: ['RevealNearbyBarbariansRange'], words: 'barbarian camps shown', gives: (v) => num(v.get('RevealNearbyBarbariansRange')) > 0 },
  { columns: ['RevealUnknownResource'], words: 'a hidden resource shown', gives: (v) => on(v.get('RevealUnknownResource')) },
  { columns: ['Tech'], words: 'a technology', gives: (v) => on(v.get('Tech')) },
  { columns: ['Experience'], words: 'experience', gives: (v) => num(v.get('Experience')) > 0 },
  { columns: ['Healing', 'DamagePrereq'], words: 'healing', gives: (v) => num(v.get('Healing')) > 0 },
  { columns: ['UpgradeUnit'], words: 'an upgrade', gives: (v) => on(v.get('UpgradeUnit')) },
  { columns: ['UnitClass'], words: 'a unit', gives: (v) => set(v.get('UnitClass')) },
  { columns: ['BarbarianUnitClass', 'MinBarbarians', 'BarbarianUnitProb'], words: 'barbarians', gives: (v) => set(v.get('BarbarianUnitClass')) && num(v.get('MinBarbarians')) > 0 },
];

/** The effects a reward ends with that are not faith for a religion. */
const otherEffects = (view: ItemView): string[] => FAMILIES.filter((f) => !f.words.startsWith('faith ') && f.gives(view)).map((f) => f.words);

/** What a reward ends up giving, with amounts ("100 gold, 20 culture"), for the preview. */
export function rewardGivesWords(v: ItemView): string[] {
  const out: string[] = [];
  const gold = num(v.get('Gold'));
  const random = randomGold(v);
  if (gold !== 0 || random > 0) out.push(random > 0 ? `${gold} to ${gold + random} gold` : `${gold} gold`);
  for (const [c, w] of [['Culture', 'culture'], ['Faith', 'faith'], ['Population', 'population'], ['Experience', 'experience'], ['Healing', 'hit points healed']] as const) if (num(v.get(c)) > 0) out.push(`${num(v.get(c))} ${num(v.get(c)) === 1 ? w.replace('points', 'point') : w}`);
  if (num(v.get('ProphetPercent')) > 0) out.push(`faith worth ${num(v.get('ProphetPercent'))}% of your next Great Prophet`);
  for (const f of FAMILIES.filter((x) => !['gold', 'culture', 'faith', 'population', 'experience', 'healing', 'faith towards a Great Prophet'].includes(x.words))) if (f.gives(v)) out.push(f.words);
  return out;
}

const REWARD_COLUMNS = [
  'Gold', 'NumGoldRandRolls', 'GoldRandAmount', 'Culture', 'Faith', 'Population', 'MapRange', 'RevealNearbyBarbariansRange', 'RevealUnknownResource', 'Tech',
  'Experience', 'Healing', 'UpgradeUnit', 'UnitClass', 'BarbarianUnitClass', 'MinBarbarians', 'PantheonFaith', 'ProphetPercent', 'Bad',
];

/** The words of a reward's message as it ends: a new reward's own (else its name); a change's new description. Undefined when it keeps the game's. */
function messageWords(view: ItemView): string | undefined {
  const c = view.component;
  if (!c) return undefined;
  const words = (view.mode === 'new' ? helpTextOf(c) : typeof c.texts.Description === 'string' ? c.texts.Description : '').trim();
  return words || undefined;
}

/** The whole numbers a text holds: "1,000" is one number, and the line in "20-40" is no minus. */
const numbersIn = (text: string): number[] =>
  [...text.replace(/\d{1,3}(?:[,\u00a0\u202f]\d{3})+(?!\d)/g, (n) => n.replace(/\D/g, '')).matchAll(/(?<!\w)-\d+|\d+/g)].map((m) => Number(m[0]));

/** The features the game has placement rules for (its 17 natural wonders), by Type. */
const PLACED_WONDERS = new Set(Object.keys(BASE_MAIN.Natural_Wonder_Placement?.rows ?? {}));

/** The list of each area that shares its game table with another list (src/core/schema/listTables.ts). */
const SHARED_LIST: Readonly<Record<string, string>> = {
  promotion: 'UnitPromotions_UnitCombats',
  unitCombat: 'UnitCombat_Promotions',
  handicap: 'HandicapInfo_Goodies',
  goodyHut: 'Goody_Handicaps',
};

export const RUIN_AND_WONDER_RULES: ItemRule[] = [
  {
    // A row one side writes and the other takes out: every writer goes row by row, so the last file to run wins, and the
    // game's order of files is not one a mod maker sees (src/core/schema/sharedLists.ts).
    id: 'sharedList.oneRowBothWays',
    areas: Object.keys(SHARED_LIST),
    lists: Object.values(SHARED_LIST),
    byOwnType: 'which rows the other side writes is asked of its own Type',
    check: (view) => {
      const t = SHARED_LIST[view.area];
      const spec = t ? childTableSpec(t) : undefined;
      if (!t || !spec) return [];
      const label = view.component ? listWords(view.component, spec).label : spec.label;
      const edit = view.ownEdit(t) ?? {};
      const removed = edit.removed ?? [];
      // What it writes itself: a new item, every row it ends with by its own list; a change, only what it adds.
      const own = view.mode === 'new' ? view.keptRows(t).filter((r) => !removed.some((k) => sameChildKey(spec, r, k))).concat(edit.added ?? []) : (edit.added ?? []);
      // A row the item adds itself: its place among them, so "Go to" lands on that row (drawnRowPlace).
      const placeOf = (row: ChildRowKey) => (view.component ? drawnRowPlace(spec, view.component, edit.added, (edit.added ?? []).find((r) => sameChildKey(spec, r, row))) : undefined);
      // A new item's own removal only leaves a row it starts with unwritten: the other side adding it is no conflict.
      return rowsBothWays(t, own, view.mode === 'new' ? [] : removed, otherSideRows(t, view.ownType, view.project, view.prefix, view.component, view.context.index?.sharedStarts)).map((x) => ({
        severity: 'error' as const,
        field: view.fieldOfList(t),
        ...(x.own === 'adds' && placeOf(x.row) !== undefined ? { row: placeOf(x.row) } : {}),
        message:
          x.own === 'adds'
            ? `${label}: it has ${describeOtherSideRow(t, x)}, but ${quotedName(x.by.name)} removes it. Only one of the two would count in the game, and you could not tell which. Keep it in one of them only.`
            : `${label}: it removes ${describeOtherSideRow(t, x)}, but ${quotedName(x.by.name)} adds it. Only one of the two would count in the game, and you could not tell which. Keep it in one of them only.`,
      }));
    },
  },
  {
    // AssignStartingPlots:GenerateNaturalWondersCandidatePlotLists lists every feature marked a natural wonder in the
    // game's order and looks up each one's placement rules by its name; one with none adds no rules (table.insert of
    // nil), so every wonder after it reads the next one's (ruins-victories-congress.md Part C; read, not tried in a game).
    id: 'feature.naturalWonderHasPlacement',
    areas: ['feature'],
    columns: ['NaturalWonder'],
    check: (view) =>
      on(view.get('NaturalWonder')) && view.ownType && !PLACED_WONDERS.has(view.ownType)
        ? [
            {
              severity: 'warning',
              field: view.fieldOf('NaturalWonder'),
              message: `it is now a natural wonder, but a new map has no placement rules for it: the map matches its rules to the natural wonders in order, so it would take one wonder’s rules and every natural wonder after it the next one’s, which may stop natural wonders being placed at all. Not tried in a game yet. Leave “${columnLabel('Features', 'NaturalWonder')}” off unless the mod is played only on maps made in World Builder.`,
            },
          ]
        : [],
  },
  {
    id: 'goodyHut.religionFaithAlone',
    areas: ['goodyHut'],
    columns: REWARD_COLUMNS,
    check: (view) => {
      const pantheon = on(view.get('PantheonFaith'));
      const prophet = num(view.get('ProphetPercent')) > 0;
      if (!pantheon && !prophet) return [];
      // Experience and healing are checked before faith for a religion (canReceiveGoody 5541-5557), so they stay safe with it.
      const checkedFirst = new Set(['experience', 'healing']);
      const others = [...(pantheon && prophet ? ['faith towards a Great Prophet'] : []), ...otherEffects(view).filter((e) => !checkedFirst.has(e)), ...(on(view.get('Bad')) ? ['a bad outcome'] : [])];
      if (others.length === 0) return [];
      const which = pantheon ? 'PantheonFaith' : 'ProphetPercent';
      return [
        {
          severity: 'error',
          field: view.fieldOf(which),
          message: `it gives ${which === 'ProphetPercent' ? 'faith towards a Great Prophet' : columnLabel(G, which).toLowerCase()} and also ${andList(others)}. With faith for a religion, ${GOODY_SKIPS_WORDS}, so the rest could be given where the game would refuse it. Make another reward for the rest.`,
        },
      ];
    },
  },
  {
    id: 'goodyHut.givesSomething',
    areas: ['goodyHut'],
    columns: REWARD_COLUMNS,
    check: (view): RuleIssue[] => {
      if (otherEffects(view).length > 0 || on(view.get('PantheonFaith')) || num(view.get('ProphetPercent')) > 0) return [];
      const bad = on(view.get('Bad'));
      return [
        {
          severity: 'warning',
          field: view.fieldOf(bad ? 'Bad' : 'Gold'),
          message: bad
            ? `it is marked a bad outcome but gives nothing: “${columnLabel(G, 'Bad')}” does nothing by itself. Give it barbarians, or another effect.`
            : 'it gives nothing: a ruin that picks it shows its message and nothing more. Give it something under What it gives, The unit that finds it or Barbarians.',
        },
      ];
    },
  },
  {
    id: 'goodyHut.barbarians',
    areas: ['goodyHut'],
    columns: ['BarbarianUnitClass', 'MinBarbarians', 'BarbarianUnitProb'],
    check: (view) => {
      const unit = set(view.get('BarbarianUnitClass'));
      const least = num(view.get('MinBarbarians'));
      if (unit && least <= 0)
        return [{ severity: 'warning', field: view.fieldOf('MinBarbarians'), message: `it names a barbarian unit, but “${columnLabel(G, 'MinBarbarians')}” is 0, so no barbarian ever appears (the game places them only while there are fewer than that), whatever the chance.` }];
      if (!unit && (least > 0 || num(view.get('BarbarianUnitProb')) > 0))
        return [{ severity: 'warning', field: view.fieldOf('BarbarianUnitClass'), message: `it asks for barbarians but names no “${columnLabel(G, 'BarbarianUnitClass')}”, so none appear. Choose one.` }];
      return [];
    },
  },
  {
    id: 'goodyHut.goldRolls',
    areas: ['goodyHut'],
    columns: ['NumGoldRandRolls', 'GoldRandAmount'],
    check: (view) =>
      num(view.get('NumGoldRandRolls')) > 0 && randomGold(view) === 0
        ? [{ severity: 'warning', field: view.fieldOf('GoldRandAmount'), message: `it multiplies a random amount of gold, but “${columnLabel(G, 'GoldRandAmount')}” is ${num(view.get('GoldRandAmount'))}, so there is none (the amount drawn is 0 up to one less than it).` }]
        : [],
  },
  {
    id: 'goodyHut.amountInWords',
    areas: ['goodyHut'],
    columns: ['Gold', 'NumGoldRandRolls', 'GoldRandAmount', 'Culture', 'Faith', 'ProphetPercent'],
    // The four rewards whose message shows the amount are known by their own Type: a copy of one is another Type.
    byOwnType: 'only the game’s Gold, Culture and faith rewards, by their own names, have the amount put in their message',
    check: (view) => {
      if ((GOODY_AMOUNT_SHOWN as readonly string[]).includes(view.ownType ?? '')) return [];
      const amount = num(view.get('Gold')) !== 0 || num(view.get('Culture')) > 0 || num(view.get('Faith')) > 0 || num(view.get('ProphetPercent')) > 0;
      // Its own words (blank, a new reward's are worked out from what it gives: ../modTexts.ts defaultRewardMessage).
      const words = messageWords(view);
      if (!amount || words === undefined) return [];
      const field = view.mode === 'new' || view.component?.texts.Description ? 'texts.Description' : view.fieldOf('Gold');
      if (!/\d/.test(words))
        return [
          {
            severity: 'warning',
            field,
            message: `the ruin’s message shows no amount for this reward. Write the amount in “What the ruin says”, for example “The ruins hold 40 Faith!”${view.mode === 'new' ? ', or leave it empty and 5CAM writes it from what the reward gives' : ''}.`,
          },
        ];
      // Numbers that match nothing it gives (the words kept after an amount changed).
      const gives = rewardGivesWords(view);
      const expected = new Set(gives.flatMap(numbersIn));
      const wrong = numbersIn(words).filter((n) => !expected.has(n));
      return wrong.length > 0
        ? [
            {
              severity: 'warning',
              field,
              message: `“What the ruin says” says ${wrong.join(', ')}, but it gives ${gives.join(', ')} (at Standard speed: culture and faith grow with slower game speeds, gold does not). ${view.mode === 'new' ? 'Change the words, or leave them empty and 5CAM writes them from what it gives.' : 'Change the words to match.'}`,
            },
          ]
        : [];
    },
  },
  {
    id: 'naturalWonder.chosen',
    areas: ['naturalWonder'],
    columns: ['OccurrenceFrequency'],
    check: (view) =>
      num(view.get('OccurrenceFrequency')) <= 0
        ? [{ severity: 'warning', field: view.fieldOf('OccurrenceFrequency'), message: `“${columnLabel(W, 'OccurrenceFrequency')}” is 0, so a new map never chooses it (it gets no ticket in the draw).` }]
        : [],
  },
  {
    id: 'naturalWonder.ownTile',
    areas: ['naturalWonder'],
    columns: NATURAL_WONDER_CORE_GROUPS.flatMap((g) => [g.any, ...g.columns]),
    check: (view) =>
      NATURAL_WONDER_CORE_GROUPS.filter((g) => !on(view.get(g.any)) && !g.columns.some((c) => on(view.get(c)))).map((g) => ({
        severity: 'warning' as const,
        field: view.fieldOf(g.any),
        message: `its own tile may have no ${g.words}: “${columnLabel(W, g.any)}” is off and none is ticked, so a new map never places it. Tick at least one, or switch “${columnLabel(W, g.any)}” on.`,
      })),
  },
  {
    id: 'naturalWonder.eitherOr',
    areas: ['naturalWonder'],
    columns: NATURAL_WONDER_EITHER_OR.flat(),
    check: (view) =>
      NATURAL_WONDER_EITHER_OR.filter(([a, b]) => on(view.get(a)) && on(view.get(b))).map(([a, b]) => ({
        severity: 'warning' as const,
        field: view.fieldOf(b),
        message: `“${columnLabel(W, a)}” and “${columnLabel(W, b)}” are both on: the map reads only “${columnLabel(W, a)}”, so the second does nothing.`,
      })),
  },
  {
    id: 'naturalWonder.coastNeedsLand',
    areas: ['naturalWonder'],
    columns: ['LandBased', 'RequireLandAdjacentToOcean', 'AvoidLandAdjacentToOcean', 'RequireLandOnePlotInland', 'AvoidLandOnePlotInland', 'RequireLandTwoOrMorePlotsInland', 'AvoidLandTwoOrMorePlotsInland'],
    check: (view) =>
      {
      if (on(view.get('LandBased'))) return [];
      const coast = ['RequireLandAdjacentToOcean', 'AvoidLandAdjacentToOcean', 'RequireLandOnePlotInland', 'AvoidLandOnePlotInland', 'RequireLandTwoOrMorePlotsInland', 'AvoidLandTwoOrMorePlotsInland'].filter((c) => on(view.get(c)));
      return coast.length === 0
        ? []
        : [{ severity: 'warning', field: view.fieldOf(coast[0]!), message: `“${columnLabel(W, 'LandBased')}” is off, so the coast rules (${coast.map((c) => `“${columnLabel(W, c)}”`).join(', ')}) are not read.` }];
    },
  },
  {
    id: 'naturalWonder.around',
    areas: ['naturalWonder'],
    columns: NATURAL_WONDER_AROUND_GROUPS.flatMap((g) => [g.care, ...g.kinds.flatMap((k) => [...aroundRowColumns(k), aroundNeedsColumn(k)])]),
    check: (view) =>
      {
      const out: RuleIssue[] = [];
      // On a change, only what it sets itself (a game wonder's own odd rows are the game's).
      const mine = (...cols: string[]) => view.mode === 'new' || cols.some((c) => view.changed(c));
      for (const g of NATURAL_WONDER_AROUND_GROUPS) {
        const care = on(view.get(g.care));
        for (const k of g.kinds) {
          const req = aroundNeedsColumn(k);
          const least = `RequiredNumberOfAdjacent${k}`;
          const avoid = `AdjacentTilesAvoid${k}`;
          const most = `MaximumAllowedAdjacent${k}`;
          // The ocean's count is read under the grassland switch: its own (hidden) switch does nothing.
          const needs = on(view.get(req)) && (k !== 'DeepWater' || num(view.get(least)) > 0);
          const limits = on(view.get(avoid));
          if ((on(view.get(`AdjacentTilesRequire${k}`)) && k !== 'DeepWater') || limits) {
            if (!care) {
              const col = limits ? avoid : req;
              if (mine(col, g.care)) out.push({ severity: 'warning', field: view.fieldOf(col), message: `“${columnLabel(W, col)}” is on, but “${columnLabel(W, g.care)}” is off, so the map does not read it.` });
              continue;
            }
          }
          if (!care) continue;
          if (needs && num(view.get(least)) > 6 && mine(least, req, g.care))
            out.push({ severity: 'warning', field: view.fieldOf(least), message: `it needs at least ${num(view.get(least))} neighbouring tiles of one kind (“${columnLabel(W, least)}”), but a tile has only 6 neighbours, so a new map never places it.` });
          else if (needs && limits && num(view.get(least)) > num(view.get(most)) && mine(least, most, req, avoid))
            out.push({ severity: 'warning', field: view.fieldOf(most), message: `it needs at least ${num(view.get(least))} and allows at most ${num(view.get(most))} of the same neighbours (“${columnLabel(W, least)}”, “${columnLabel(W, most)}”), so a new map never places it.` });
        }
      }
      return out;
    },
  },
  {
    // Reshaping happens after its tile is chosen (AttemptToPlaceNaturalWonder): a wonder allowed on snow only but turned
    // to grassland is never seen on snow.
    id: 'naturalWonder.reshapeAgainstTile',
    areas: ['naturalWonder'],
    columns: ['ChangeCoreTileTerrainToGrass', 'ChangeCoreTileTerrainToPlains', 'CoreTileCanBeAnyTerrainType', ...TERRAINS.map((t) => `CoreTileCanBe${t}`)],
    check: (view) =>
      {
      if (on(view.get('CoreTileCanBeAnyTerrainType'))) return [];
      const to = on(view.get('ChangeCoreTileTerrainToGrass')) ? 'Grass' : on(view.get('ChangeCoreTileTerrainToPlains')) ? 'Plains' : undefined;
      if (!to) return [];
      // Terrains it may be placed on that are not the one it turns its tile into: there it is never seen as placed.
      const others = TERRAINS.filter((t) => t !== to && on(view.get(`CoreTileCanBe${t}`)));
      if (others.length === 0 && on(view.get(`CoreTileCanBe${to}`))) return [];
      const col = `ChangeCoreTileTerrainTo${to}`;
      return [
        {
          severity: 'warning',
          field: view.fieldOf(col),
          message: `“${columnLabel(W, col)}” is on, so the tile it is placed on becomes ${to === 'Grass' ? 'grassland' : 'plains'} once chosen${others.length ? ` (on ${others.map((t) => columnLabel(W, `CoreTileCanBe${t}`).toLowerCase()).join(', ')} too)` : ''}: the terrains its own tile may be are where it can go, not how it looks after. Switch “${columnLabel(W, col)}” off to keep its tile as it is.`,
        },
      ];
    },
  },
  {
    // Terrain lies in patches on a map, so a tile whose every allowed terrain may have none of itself next to it fits
    // few or no places (read; not tried in a game).
    id: 'naturalWonder.tileAgainstAround',
    areas: ['naturalWonder'],
    columns: ['CoreTileCanBeAnyTerrainType', 'AdjacentTilesCareAboutTerrainTypes', ...TERRAINS.flatMap((t) => [`CoreTileCanBe${t}`, `AdjacentTilesAvoid${t}`, `MaximumAllowedAdjacent${t}`])],
    check: (view) =>
      {
      if (on(view.get('CoreTileCanBeAnyTerrainType')) || !on(view.get('AdjacentTilesCareAboutTerrainTypes'))) return [];
      const allowed = TERRAINS.filter((t) => on(view.get(`CoreTileCanBe${t}`)));
      if (allowed.length === 0) return [];
      const shut = allowed.every((t) => on(view.get(`AdjacentTilesAvoid${t}`)) && num(view.get(`MaximumAllowedAdjacent${t}`)) === 0);
      return shut
        ? [{ severity: 'warning', field: view.fieldOf('CoreTileCanBeAnyTerrainType'), message: 'every terrain its own tile may be is limited to 0 among the tiles around it (The tiles around it), and terrain lies in patches, so it fits few places or none.' }]
        : [];
    },
  },
  {
    // A land combat unit boards a ship only by the embarkation promotion, which it gets only if its unit type can take it
    // (CvUnit.cpp 528-537, CvTeam.cpp 3155-3161; CvPlayer::GetEmbarkationPromotion picks which of the three).
    id: 'unit.typeCanEmbark',
    areas: ['unit'],
    columns: ['CombatClass', 'Domain', 'Combat', 'RangedCombat'],
    check: (view) => {
      const type = view.get('CombatClass');
      if (!set(type) || view.get('Domain') !== 'DOMAIN_LAND' || (num(view.get('Combat')) <= 0 && num(view.get('RangedCombat')) <= 0)) return [];
      const ut = viewOfType('UnitCombatInfos', type, view.context);
      if (!ut) return [];
      const can = new Set(ut.rows('UnitCombat_Promotions').map((r) => String(r.PromotionType)));
      const missing = EMBARK.filter((e) => !can.has(e.type));
      if (missing.length === 0) return [];
      const name = ut.component && !('existing' in ut.component.row) ? quotedName(ut.component.name) : 'its combat type';
      return [
        {
          severity: 'warning',
          field: view.fieldOf('CombatClass'),
          message: `${name} cannot take ${andList(missing.map((e) => e.words))}, so this land unit ${missing[0]!.type === EMBARK[0]!.type ? 'can never board a ship' : 'misses that stage of boarding ships'}. Add ${missing.length === 1 ? 'it' : 'them'} to the combat type’s “Promotions it can take”.`,
        },
      ];
    },
  },
  {
    // GoodyHutPopup.lua 23-31 fills the amount only for the four rewards by name: Low and High gold share the Gold
    // reward's words, gap and all.
    id: 'goodyHut.sharedTextGap',
    areas: ['goodyHut', 'handicap'],
    lists: ['Goody_Handicaps', 'HandicapInfo_Goodies'],
    byOwnType: 'which reward it is, by its own Type',
    check: (view) => {
      const rewards = view.area === 'goodyHut' ? (view.ownType && GOODY_SHARED_TEXT[view.ownType] && view.rows('Goody_Handicaps').length > 0 ? [view.ownType] : []) : view.rows('HandicapInfo_Goodies').map((r) => String(r.GoodyType)).filter((g) => GOODY_SHARED_TEXT[g]);
      const out: RuleIssue[] = [];
      for (const g of rewards) {
        const reward = gameRowView('goodyHut', g, view.context);
        const own = (view.project?.components ?? []).some((c) => 'existing' in c.row && c.area === 'goodyHut' && c.row.existing === g && typeof c.texts.Description === 'string' && c.texts.Description.trim());
        if (own || reward.rows('Goody_Handicaps').length === 0) continue;
        out.push({
          severity: 'warning',
          field: view.area === 'goodyHut' ? 'texts.Description' : view.fieldOfList('HandicapInfo_Goodies'),
          message: `the game’s “${goodyLabel(g)}” reward is found in ruins here, but its message is the gold reward’s, whose gap for the amount the game fills only for the gold reward itself: it would show the gap unfilled. Give it new words under “What the ruin says” in a change to it.`,
        });
      }
      return out;
    },
  },
  {
    // The four rewards' message gap is filled with the gold given, else the culture, else the faith (CvPlayer.cpp
    // 6378-6395): a change that gives another kind than its words count shows the wrong number.
    id: 'goodyHut.textKindMatches',
    areas: ['goodyHut'],
    columns: ['Gold', 'NumGoldRandRolls', 'GoldRandAmount', 'Culture', 'Faith', 'ProphetPercent', 'PantheonFaith'],
    check: (view) => {
      const textKind = GOODY_TEXT_KIND[view.ownType as keyof typeof GOODY_TEXT_KIND];
      if (!textKind || view.mode !== 'existing' || (typeof view.component?.texts.Description === 'string' && view.component.texts.Description.trim())) return [];
      const gold = num(view.get('Gold')) + num(view.get('NumGoldRandRolls')) * Math.max(0, num(view.get('GoldRandAmount')) - 1) > 0;
      const given = gold ? 'gold' : num(view.get('Culture')) > 0 ? 'culture' : num(view.get('Faith')) > 0 || num(view.get('ProphetPercent')) > 0 || on(view.get('PantheonFaith')) ? 'faith' : undefined;
      if (!given || given === textKind) return [];
      return [
        {
          severity: 'warning',
          field: 'texts.Description',
          message: `its message counts ${textKind}, but the number the game puts in it is the ${given} given, so it would read as that much ${textKind}. Give it new words under “What the ruin says”.`,
        },
      ];
    },
  },
  {
    // A new reward keeps what its base gives: setting another kind of reward adds to it (100 gold, and Culture's 20).
    id: 'goodyHut.baseEffectKept',
    areas: ['goodyHut'],
    columns: REWARD_COLUMNS,
    byOwnType: 'about what it sets against what its base gives',
    check: (view) => {
      if (view.mode !== 'new') return [];
      const base = view.before();
      if (!base) return [];
      const family = (cols: readonly string[]) => FAMILIES.filter((f) => f.columns.some((c) => cols.includes(c)));
      const setHere = family(view.columnsSet());
      const kept = FAMILIES.filter((f) => f.gives(base) && f.gives(view) && !f.columns.some((c) => view.changed(c)));
      const added = setHere.filter((f) => !f.gives(base) && f.gives(view));
      if (added.length === 0 || kept.length === 0) return [];
      return [
        {
          severity: 'warning',
          field: view.fieldOf(kept[0]!.columns[0]!),
          message: `it gives ${andList(added.map((f) => f.words))}, and still ${andList(kept.map((f) => f.words))} from the reward it is based on. Set ${kept.length === 1 ? 'that' : 'those'} to 0 (or No) if the new one should be the only thing it gives.`,
        },
      ];
    },
  },
];

/**
 * The Great Barrier Reef and the Rock of Gibraltar are placed by special rules of their own: the map script reads none
 * of their own-tile, neighbour, coast or reshaping rules, so none of those checks applies to them.
 */
const OWN_METHOD_SKIPS = new Set(['naturalWonder.ownTile', 'naturalWonder.eitherOr', 'naturalWonder.coastNeedsLand', 'naturalWonder.around', 'naturalWonder.reshapeAgainstTile', 'naturalWonder.tileAgainstAround']);
for (const rule of RUIN_AND_WONDER_RULES) {
  if (!OWN_METHOD_SKIPS.has(rule.id)) continue;
  const check = rule.check;
  rule.check = (view) => (NATURAL_WONDERS_OWN_METHOD.includes(view.ownType ?? '') ? [] : check(view));
}

