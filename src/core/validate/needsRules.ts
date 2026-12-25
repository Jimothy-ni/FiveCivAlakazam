/**
 * Boxes that do nothing, or do harm, without another one, and boxes whose number works otherwise than a player expects.
 * Each problem goes to the box that mends it ("Go to"). Written once over the item as it ends (./itemRules.ts), for a new
 * item and a change alike. The game code each reads is cited with it.
 */

import { HELD_AT_0, WHOLE_HUNDREDS, wholeHundredsWords } from '../wholeHundreds';
import type { ItemRule, RuleIssue } from './itemRules';
import type { ItemView } from '../itemView';
import { columnLabel } from '../schema/tableFields';
import { childTableSpec } from '../schema/childTables';
import { BUILDING_BY_TYPE } from '../schema/catalog';
import { isNew, textKey } from '../types';
import { CONTROL_WORDS_UNSEEN } from '../schema/tweaks';
import { isYes as on } from '../yes';
import { num, set } from '../cells';

const label = (view: ItemView, column: string) => `“${columnLabel(view.table!, column)}”`;

/** A box that needs another: `has` it set and `without` the other, the problem lands on the other's box. */
interface Needs {
  id: string;
  area: 'belief' | 'building' | 'policy';
  column: string;
  needs: string;
  /** A list that needs the box as the column does. */
  list?: string;
  has: (view: ItemView) => boolean;
  without: (view: ItemView) => boolean;
  says: (column: string, needs: string) => string;
  /** The game breaks without the other, not only ignores the box. */
  breaks?: true;
}

export const NEEDS: readonly Needs[] = [
  {
    // CvBeliefClasses.cpp 1086: the wonder's era must be before this one, and none is before "no era".
    id: 'belief.wonderProductionNeedsEra',
    area: 'belief', column: 'WonderProductionModifier', needs: 'ObsoleteEra',
    has: (v) => num(v.get('WonderProductionModifier')) !== 0,
    without: (v) => !set(v.get('ObsoleteEra')),
    says: (c, n) => `${c} does nothing without ${n}: the game counts it only for wonders from before that era, and with none set it counts for no wonder. Choose an era.`,
  },
  {
    // CvReligionClasses.cpp 1736-1746: read only when the strength is above 0.
    id: 'belief.doublingNeedsStrength',
    area: 'belief', column: 'SpreadModifierDoublingTech', needs: 'SpreadStrengthModifier',
    has: (v) => set(v.get('SpreadModifierDoublingTech')),
    without: (v) => num(v.get('SpreadStrengthModifier')) <= 0,
    says: (c, n) => `${c} doubles only the number in ${n}, which is 0, so the technology changes nothing. Give that box a number.`,
  },
  {
    // CvCity.cpp 12302-12307: the city needs a religion, more than a pantheon. 12371-12420: every other check of a purchase with faith sits inside "if it is unlocked by a belief"; 12020 adds one more each time.
    id: 'building.faithPriceNeedsBelief',
    area: 'building', column: 'FaithCost', needs: 'UnlockedByBelief',
    has: (v) => num(v.get('FaithCost')) > 0,
    without: (v) => !on(v.get('UnlockedByBelief')),
    says: (c, n) => `it has a ${c} but ${n} is off, and then the game checks nothing else: anyone can buy it in any city that follows a religion, without its technology, again and again. Turn that on, and let a belief allow the building.`,
  },
  {
    // CvCityCitizens.cpp 2049-2085: a citizen who takes the slot is counted under its kind, and "none" is a place before the list.
    id: 'building.specialistSlotsNeedKind',
    area: 'building', column: 'SpecialistCount', needs: 'SpecialistType', breaks: true,
    has: (v) => num(v.get('SpecialistCount')) > 0,
    without: (v) => !set(v.get('SpecialistType')),
    says: (c, n) => `it has a number in ${c} but nothing under ${n}. The game then counts a specialist of no kind in a place outside its list, and may crash. Choose a kind, or set the number to 0.`,
  },
  {
    id: 'building.greatWorkSlotsNeedKind',
    area: 'building', column: 'GreatWorkCount', needs: 'GreatWorkSlotType',
    has: (v) => num(v.get('GreatWorkCount')) > 0,
    without: (v) => !set(v.get('GreatWorkSlotType')),
    says: (c, n) => `it has a number in ${c} but nothing under ${n}, so no Great Work fits. Choose a kind, or set the number to 0.`,
  },
  {
    // CvPlayer.cpp 21241-21280: free units and Great People are given only inside this test.
    id: 'policy.freeUnitsNeedSwitch',
    area: 'policy', column: 'NumFreeGreatPeople', needs: 'IncludesOneShotFreeUnits', list: 'Policy_FreeUnitClasses',
    has: (v) => num(v.get('NumFreeGreatPeople')) > 0 || v.rows('Policy_FreeUnitClasses').length > 0,
    without: (v) => !on(v.get('IncludesOneShotFreeUnits')),
    says: (_c, n) => `it gives free units or Great People, but ${n} is off, so none come. Turn it on.`,
  },
];

/** Whether several cities of one player can have it: not a wonder, a national wonder or a building only given free. */
function inSeveralCities(view: ItemView): boolean {
  const c = view.component;
  const mode = c && isNew(c, 'building') ? c.ext.availability.mode : undefined;
  if (mode === 'wonder' || mode === 'national' || mode === 'freeOnly') return false;
  if (mode && mode !== 'unique') return true;
  const type = mode ? view.sourceType : view.ownType;
  const base = type ? BUILDING_BY_TYPE.get(type) : undefined;
  const kind = BUILDING_BY_TYPE.get(base?.replaces ?? type ?? '')?.kind;
  return kind !== 'worldWonder' && kind !== 'nationalWonder';
}

const CONTROL_TEXTS = ['Description', 'Help', 'DisabledHelp'];

export const NEEDS_RULES: ItemRule[] = [
  ...NEEDS.map((n): ItemRule => ({
    id: n.id,
    areas: [n.area],
    columns: [n.column, n.needs],
    ...(n.list ? { lists: [n.list] } : {}),
    check: (view) =>
      n.has(view) && n.without(view) ? [{ severity: n.breaks ? 'error' : 'warning', field: view.fieldOf(n.needs), message: n.says(label(view, n.column), label(view, n.needs)) }] : [],
  })),
  {
    id: 'mod.wholeHundredsOnly',
    areas: Object.keys(WHOLE_HUNDREDS),
    columns: [...new Set(Object.values(WHOLE_HUNDREDS).flatMap((t) => t.columns))],
    check: (view) => {
      const { table, columns } = WHOLE_HUNDREDS[view.area]!;
      return columns
        .filter((c) => num(view.value(table, c)) % 100 !== 0 || num(view.value(table, c)) < 0)
        .map((c): RuleIssue => {
          const v = num(view.value(table, c));
          return {
            severity: 'warning',
            field: view.fieldOf(c, table),
            message: `“${columnLabel(table, c)}” is ${v}, but the game counts only whole hundreds here: ${wholeHundredsWords(v, HELD_AT_0.has(c))}. Type 100, 200 and so on.`,
          };
        });
    },
  },
  {
    // CvEspionageClasses.cpp 206, 1450-1467: three ranks, unchecked; CvPlayer.cpp 8187-8190: each building adds its own.
    id: 'building.spyRankInSeveralCities',
    areas: ['building'],
    columns: ['SpyRankChange'],
    check: (view) =>
      num(view.get('SpyRankChange')) > 0 && inSeveralCities(view)
        ? [{ severity: 'warning', field: view.fieldOf('SpyRankChange'), message: `each city’s building adds to ${label(view, 'SpyRankChange')}, and spies have only three ranks: with more than 2 in all, new spies get a rank that does not exist and the spy screen may stop with an error. Use it on a wonder or national wonder.` }]
        : [],
  },
  {
    // CvPlayer.cpp 8250, 10800-10804: the numbers are added up, then the policies are divided by the sum.
    id: 'building.happinessPerPoliciesInSeveralCities',
    areas: ['building'],
    columns: ['HappinessPerXPolicies'],
    check: (view) =>
      num(view.get('HappinessPerXPolicies')) > 0 && inSeveralCities(view)
        ? [{ severity: 'warning', field: view.fieldOf('HappinessPerXPolicies'), message: `${label(view, 'HappinessPerXPolicies')} gives less with every city that has this building: the numbers add up, so two with ${num(view.get('HappinessPerXPolicies'))} give 1 happiness for every ${2 * num(view.get('HappinessPerXPolicies'))} policies. Use it on a wonder or national wonder.` }]
        : [],
  },
  {
    // CvPlayer.cpp 581, 6737, 20859: added to a limit of -1, which means none.
    id: 'policy.workerLimit',
    areas: ['policy'],
    columns: ['NumExtraBuilders'],
    check: (view) => {
      const n = num(view.get('NumExtraBuilders'));
      return n > 0
        ? [{ severity: 'warning', field: view.fieldOf('NumExtraBuilders'), message: `${label(view, 'NumExtraBuilders')} is ${n}: it gives no Workers. The player ${n === 1 ? 'can never train a Worker again' : `can train no more Workers once they have ${n - 1}`}. Clear it, and use the list “${childTableSpec('Policy_FreeUnitClasses')?.label}” to give Workers.` }]
        : [];
    },
  },
  {
    // CvPlayer.cpp 17508-17512: the total × the number / 100.
    id: 'policy.strategicResourcesLess',
    areas: ['policy'],
    columns: ['StrategicResourceMod'],
    check: (view) => {
      const n = num(view.get('StrategicResourceMod'));
      return n !== 0 && n <= 100
        ? [{ severity: 'warning', field: view.fieldOf('StrategicResourceMod'), message: `${label(view, 'StrategicResourceMod')} is ${n}, ${n === 100 ? 'which changes nothing' : 'which takes strategic resources away'}: the number is what the player ends with, not what is added. For ${Math.max(n, 0) || 25}% more, type ${100 + (Math.max(n, 0) || 25)}.` }]
        : [];
    },
  },
  {
    // CvTeam.cpp 5418 ("!= NULL"): the Settler is unit number 0, which the game takes for none.
    id: 'technology.firstUnitNotSettler',
    areas: ['technology'],
    columns: ['FirstFreeUnitClass'],
    check: (view) =>
      view.get('FirstFreeUnitClass') === 'UNITCLASS_SETTLER'
        ? [{ severity: 'warning', field: view.fieldOf('FirstFreeUnitClass'), message: `${label(view, 'FirstFreeUnitClass')} is a Settler, which never comes: a slip in the game takes it for no unit. Choose another unit.` }]
        : [],
  },
  {
    id: 'control.wordsUnseen',
    areas: ['control'],
    texts: CONTROL_TEXTS,
    check: (view) => {
      const first = CONTROL_TEXTS.find((t) => !!view.component?.texts?.[t]?.trim());
      return first ? [{ severity: 'warning', field: textKey(first), message: `its new words do nothing in the game. ${CONTROL_WORDS_UNSEEN}` }] : [];
    },
  },
];
