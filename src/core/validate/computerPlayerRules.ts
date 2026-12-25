/**
 * The game rules of a change to how the computer players behave, written once over the row as
 * it ends (./itemRules.ts). Every rule is read in the game's code (docs/reference/game-code/setup-lists-and-strategies.md,
 * "How the computer plays" and "What 5CAM offers: how the computer plays"); the areas have no new item of their own (a leaning of this mod's own is checked by
 * ./validateAiLeaning.ts, and 5CAM writes its timing itself).
 */

import type { ItemRule, RuleIssue } from './itemRules';
import type { ItemView } from '../itemView';
import { itemView } from '../itemView';
import { columnLabel } from '../schema/tableFields';
import { childTableSpec } from '../schema/childTables';
import { listWords } from '../schema/listWords';
import { BASE_CHILD, BASE_MAIN } from '../schema/baseRows.generated';
import { baseChildRows } from '../schema/baseRows';
import { GRAND_STRATEGY_LABELS, POSITION_LABELS, STRATEGY_AREAS, strategyWords, TACTICAL_MOVE_LABELS, TACTICAL_MOVES_RUN_BY_ANOTHER, type StrategyArea } from '../schema/aiStrategies';
import { slotRoles } from '../schema/childTables/aiStrategies';
import { PLACED_LISTS } from '../schema/baseRows';
import { DB_UNIT_AIS } from '../schema/civ5db.generated';
import { isNew, isTweak } from '../types';
import { isYes as on } from '../yes';
import { num, set } from '../cells';

/** The personality list of each strategy area. */
const PERSONALITY_LIST: Readonly<Record<StrategyArea, string>> = {
  economicStrategy: 'AIEconomicStrategy_PersonalityFlavorThresholdMods',
  militaryStrategy: 'AIMilitaryStrategy_PersonalityFlavorThresholdMods',
  cityStrategy: 'AICityStrategy_PersonalityFlavorThresholdMods',
};

/**
 * The strategies whose test adds the leader's personality list to the trigger number (GetWeightThresholdModifier, or
 * its division for "Needs happiness"): read by each test in the game's code (CvEconomicAI.cpp 3184, 3250, 3296, 3444,
 * 3488; CvMilitaryAI.cpp 4518; CvCityStrategyAI.cpp 2190, 2343, 2391, 2519). Every other test never reads the list.
 */
export const PERSONALITY_READ: ReadonlySet<string> = new Set([
  'ECONOMICAISTRATEGY_NEED_HAPPINESS',
  'ECONOMICAISTRATEGY_CITIES_NEED_NAVAL_GROWTH',
  'ECONOMICAISTRATEGY_CITIES_NEED_NAVAL_TILE_IMPROVEMENT',
  'ECONOMICAISTRATEGY_TRADE_WITH_CITY_STATE',
  'ECONOMICAISTRATEGY_CONCERT_TOUR',
  'MILITARYAISTRATEGY_ERADICATE_BARBARIANS',
  'AICITYSTRATEGY_WANT_TILE_IMPROVERS',
  'AICITYSTRATEGY_ENOUGH_TILE_IMPROVERS',
  'AICITYSTRATEGY_NEED_NAVAL_GROWTH',
  'AICITYSTRATEGY_CAPITAL_NEED_SETTLER',
]);

/**
 * The tests that divide by the trigger number (with the personality list added, for the last two): 0 makes the game
 * divide by zero, which ends the game (CvEconomicAI.cpp 3187-3188, 3251-3254, 3297-3300).
 */
const DIVIDES_BY_TRIGGER: ReadonlySet<string> = new Set([
  'ECONOMICAISTRATEGY_NEED_HAPPINESS',
  'ECONOMICAISTRATEGY_CITIES_NEED_NAVAL_GROWTH',
  'ECONOMICAISTRATEGY_CITIES_NEED_NAVAL_TILE_IMPROVEMENT',
]);

/** A leader's goal runs from 0 to 20 (PERSONALITY_FLAVOR_MIN_VALUE and _MAX_VALUE, CvFlavorManager.cpp 448-449). */
const GOAL_MAX = 20;

const STRATEGY_AREA_LIST = Object.keys(STRATEGY_AREAS) as StrategyArea[];

function strategyOf(view: ItemView): { area: StrategyArea; type: string } | undefined {
  const area = view.area as StrategyArea;
  return STRATEGY_AREA_LIST.includes(area) && view.ownType ? { area, type: view.ownType } : undefined;
}

/** The unit roles some unit of the game or this mod ends with (Unit_AITypes, as each ends): what an army's place can take. */
function rolesUnitsHave(view: ItemView): Set<string> {
  const roles = new Set<string>();
  const mods = new Set<string>();
  for (const c of view.project?.components ?? []) {
    if (!isNew(c, 'unit') && !(isTweak(c) && c.area === 'unit')) continue;
    const v = itemView(c, view.context);
    if (v.ownType) mods.add(v.ownType);
    for (const r of v.rows('Unit_AITypes')) if (set(r.UnitAIType)) roles.add(r.UnitAIType);
  }
  for (const unit of Object.keys(BASE_CHILD.Unit_AITypes?.rows ?? {})) {
    if (mods.has(unit)) continue;
    for (const r of baseChildRows('Unit_AITypes', unit)) if (set(r.UnitAIType)) roles.add(r.UnitAIType);
  }
  return roles;
}

const roleWords = (t: string) => DB_UNIT_AIS.find((u) => u.type === t)?.label ?? t;

// CvAIOperation.cpp 2787, 3025, 3369 and 5064 always assign the civilian to index 0.
// CvArmyAI.cpp 353–361 allocates only the listed slots, and 662 indexes without a bounds check.
const CIVILIAN_FIRST = new Map([
  ['MUFORMATION_SETTLER_ESCORT', 'UNITAI_SETTLE'],
  ['MUFORMATION_QUICK_COLONY_SETTLER', 'UNITAI_SETTLE'],
  ['MUFORMATION_COLONIZATION_PARTY', 'UNITAI_SETTLE'],
  ['MUFORMATION_MERCHANT_ESCORT', 'UNITAI_MERCHANT'],
  ['MUFORMATION_CONCERT_TOUR', 'UNITAI_MUSICIAN'],
]);

export const COMPUTER_PLAYER_RULES: ItemRule[] = [
  {
    id: 'strategy.triggerNotRead',
    areas: STRATEGY_AREA_LIST,
    columns: ['WeightThreshold'],
    lists: Object.values(PERSONALITY_LIST),
    check: (view) => {
      const s = strategyOf(view);
      const w = s && strategyWords(s.area, s.type);
      if (!s || !w) return [];
      const out: RuleIssue[] = [];
      const T = STRATEGY_AREAS[s.area].table;
      if (!w.trigger && view.changed('WeightThreshold')) {
        out.push({ severity: 'warning', field: view.fieldOf('WeightThreshold'), message: `“${columnLabel(T, 'WeightThreshold')}” does nothing for “${w.label}”: the game never reads it there.` });
      }
      const list = PERSONALITY_LIST[s.area];
      if (!PERSONALITY_READ.has(s.type) && view.editsList(list)) {
        out.push({ severity: 'warning', field: view.fieldOfList(list), message: `“${view.component ? listWords(view.component, childTableSpec(list)!).label : list}” does nothing for “${w.label}”: the game never reads it there.` });
      }
      return out;
    },
  },
  {
    id: 'strategy.divideByZero',
    areas: ['economicStrategy'],
    columns: ['WeightThreshold'],
    lists: [PERSONALITY_LIST.economicStrategy],
    check: (view) => {
      const s = strategyOf(view);
      if (!s || !DIVIDES_BY_TRIGGER.has(s.type)) return [];
      const label = strategyWords(s.area, s.type)?.label ?? s.type;
      const trigger = num(view.get('WeightThreshold'));
      const field = view.fieldOf('WeightThreshold');
      // "Needs happiness" divides by the trigger number alone; the two others by it plus the personality list.
      const mods = s.type === 'ECONOMICAISTRATEGY_NEED_HAPPINESS' ? [] : view.rows(PERSONALITY_LIST.economicStrategy).map((r) => num(r.Flavor));
      const low = trigger + mods.reduce((a, m) => a + Math.min(0, m * GOAL_MAX), 0);
      const high = trigger + mods.reduce((a, m) => a + Math.max(0, m * GOAL_MAX), 0);
      if (mods.every((m) => m === 0) && trigger === 0) {
        return [{ severity: 'error', field, message: `“${label}”: with a trigger number of 0 the game would stop working. Give it any other number.` }];
      }
      if (low <= 0 && high >= 0 && mods.some((m) => m !== 0)) {
        return [
          {
            severity: 'warning',
            field,
            message: `“${label}”: for some leaders the trigger number, with their personality added, can come to 0, and the game would then stop working. Keep the trigger number above what the personality list can take away (a leader’s goal is at most ${GOAL_MAX}).`,
          },
        ];
      }
      return [];
    },
  },
  {
    id: 'strategy.neverOff',
    areas: STRATEGY_AREA_LIST,
    columns: ['CheckTriggerTurnCount', 'TechObsolete', 'Permanent'],
    check: (view) => {
      const s = strategyOf(view);
      if (!s || !set(view.get('TechObsolete'))) return [];
      const T = STRATEGY_AREAS[s.area].table;
      const never = num(view.get('CheckTriggerTurnCount')) <= 0;
      const permanent = s.area === 'cityStrategy' && on(view.get('Permanent'));
      if (!never && !permanent) return [];
      const why = permanent ? `“${columnLabel(T, 'Permanent')}” is on` : `“${columnLabel(T, 'CheckTriggerTurnCount')}” is 0`;
      return [
        {
          severity: 'warning',
          field: view.fieldOf(permanent ? 'Permanent' : 'CheckTriggerTurnCount'),
          message: `${why}, so once on it is never tested again: “${columnLabel(T, 'TechObsolete')}” only keeps it from starting, and never switches it off.`,
        },
      ];
    },
  },
  {
    id: 'tacticalMove.runByAnother',
    areas: ['tacticalMove'],
    columns: ['Priority'],
    check: (view) =>
      view.ownType && TACTICAL_MOVES_RUN_BY_ANOTHER.includes(view.ownType) && num(view.get('Priority')) >= 0
        ? [
            {
              severity: 'warning',
              field: view.fieldOf('Priority'),
              message: `“${TACTICAL_MOVE_LABELS[view.ownType] ?? view.ownType}” takes no turn of its own: ${view.ownType === 'TACTICAL_UNASSIGNED' ? 'it is no move at all, so a place does nothing' : `the game makes it inside “${TACTICAL_MOVE_LABELS.TACTICAL_OFFENSIVE_POSTURE_MOVES}”, in each battle area that calls for it; given a place of its own it would also be made outside any battle area, which the game is not made for`}. Leave “${columnLabel('TacticalMoves', 'Priority')}” below 0.`,
            },
          ]
        : [],
  },
  {
    id: 'grandStrategy.pull',
    areas: ['grandStrategy'],
    lists: ['AIGrandStrategy_Flavors', 'AIGrandStrategy_Yields'],
    check: (view) => {
      const type = view.ownType ?? '';
      const plan = GRAND_STRATEGY_LABELS[type] ?? type;
      const pull = view.rows('AIGrandStrategy_Flavors');
      const out: RuleIssue[] = [];
      if (!pull.some((r) => num(r.Flavor) > 0)) {
        out.push({
          severity: 'warning',
          field: view.fieldOfList('AIGrandStrategy_Flavors'),
          message: `${plan}: no leader’s personality pulls towards it any more, so only the game’s situation (and chance) makes a computer player choose it.`,
        });
      }
      const production = view.rows('AIGrandStrategy_Yields').some((r) => r.YieldType === 'YIELD_PRODUCTION' && num(r.Yield) > 0);
      const offense = pull.some((r) => r.FlavorType === 'FLAVOR_OFFENSE' && num(r.Flavor) > 0);
      const spaceship = pull.some((r) => r.FlavorType === 'FLAVOR_SPACESHIP' && num(r.Flavor) > 0);
      if (production && !offense && !spaceship) {
        out.push({
          severity: 'warning',
          field: view.fieldOfList('AIGrandStrategy_Yields'),
          message: `${plan}: its production goes nowhere: the game gives it to army cities only for a plan with an Offence pull, and to spaceship cities only for one with a Spaceship pull.`,
        });
      } else if (production && offense && type !== 'AIGRANDSTRATEGY_CONQUEST') {
        out.push({
          severity: 'warning',
          field: view.fieldOfList('AIGrandStrategy_Flavors'),
          message: `${plan}: with an Offence pull, its production goes to army cities, as the domination plan’s does: the game counts any plan with an Offence pull as a military one when it gives cities their roles.`,
        });
      }
      return out;
    },
  },
  {
    id: 'formation.unfillable',
    areas: ['formation'],
    lists: ['MultiUnitFormation_SlotEntries'],
    check: (view) => {
      const rows = view.rows('MultiUnitFormation_SlotEntries');
      const field = view.fieldOfList('MultiUnitFormation_SlotEntries');
      const civilian = CIVILIAN_FIRST.get(view.ownType ?? '');
      if (rows.length === 0) {
        return civilian
          ? [{ severity: 'error', field, message: 'this army needs a first place. The game always puts its civilian there, and may stop working if the army has no places. Put the civilian’s place back.' }]
          : [{ severity: 'warning', field, message: 'the army has no places left, so it gathers no units for its attack or escort.' }];
      }
      const roles = rolesUnitsHave(view);
      const place = PLACED_LISTS.MultiUnitFormation_SlotEntries!;
      // The export sorts by place, including gaps left by removing earlier rows.
      const first = civilian ? rows.reduce((a, b) => num(a[place]) < num(b[place]) ? a : b) : undefined;
      const warnings: RuleIssue[] = [];
      if (first && civilian && !slotRoles(first).includes(civilian)) {
        warnings.push({ severity: 'warning', field, message: `place ${num(first[place])} is now first. The game always puts its civilian there, whatever roles you choose. Give this place the “${roleWords(civilian)}” role, or put the civilian’s place first.` });
      }
      return warnings.concat(rows
        .filter((r) => r !== first && on(r.RequiredSlot) && !slotRoles(r).some((t) => roles.has(t)))
        .map((r) => ({
          severity: 'warning' as const,
          field: view.fieldOfList('MultiUnitFormation_SlotEntries'),
          message: `place ${num(r[place])} (${POSITION_LABELS[String(r.MultiUnitPositionType)] ?? 'no position'}) is needed before the army sets out, but no unit of the game or this mod has the role ${slotRoles(r).map((t) => `“${roleWords(t)}”`).join(' or ') || 'it names'}, so the army never sets out and the attack it is for never happens.`,
        })));
    },
  },
  {
    id: 'specialUnit.neverBuilt',
    areas: ['specialUnit'],
    columns: ['Valid'],
    check: (view) => {
      if (on(view.get('Valid')) || !view.ownType) return [];
      // A project that lets everyone build the kind: the game's (none sets one) or this mod's, as each ends.
      const projects = (view.project?.components ?? []).filter((c) => isNew(c, 'project') || (isTweak(c) && c.area === 'project'));
      const mine = projects.some((c) => itemView(c, view.context).get('EveryoneSpecialUnit') === view.ownType);
      const game = Object.values(BASE_MAIN.Projects?.rows ?? {}).some((r) => r.EveryoneSpecialUnit === view.ownType);
      return mine || game
        ? []
        : [
            {
              severity: 'warning',
              field: view.fieldOf('Valid'),
              message: `“${columnLabel('SpecialUnits', 'Valid')}” is off and no project lets everyone build them, so no player can ever train a unit of this kind. Give a project “Lets everyone build” this kind, or switch it back on.`,
            },
          ];
    },
  },
];
