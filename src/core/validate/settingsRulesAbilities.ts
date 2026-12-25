/**
 * Rules from following every box of unique abilities, units, eras, World Congress projects and theming sets into the
 * game's code: a value that breaks the game, and a box that does nothing until another one is set. Each with the file
 * and line it was read in; written once over the item as it ends (./itemRules.ts), for a new item and a change alike.
 * (Promotions, improvements, resources, natural wonders and leaders: ./settingsRules.ts.)
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { gameRowView, oncePerPass, typeNameOf, viewOfType, type ItemView } from '../itemView';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { columnLabel } from '../schema/tableFields';
import { childTableSpec } from '../schema/childTables';
import { UNIT_ACTION_WORDS_REPLACED, UNIT_ACTION_WORDS_WHY } from '../schema/tweaks';
import { andList } from '../format';
import { textKey } from '../types';
import { addedRowPlace } from './childRows';
import { civilizationBuildings } from './otherSettingsRules';
import { isYes as on } from '../yes';
import { num, set } from '../cells';

const nameOf = (type: string, view: ItemView) => typeNameOf(type, view.context);
const box = (table: string, column: string) => `“${columnLabel(table, column)}”`;

/** The room a building has for theming sets (MAX_THEMING_BONUSES, CvBuildingClasses.h 15). */
const THEMING_ROOM = 12;

/** The ability's own table: a new civilization's is written with it, a change to a game ability is its own area. */
const abilityTable = (view: ItemView) => ((view.mode === 'new' ? 'Traits' : view.table) === 'Traits' ? 'Traits' : undefined);

/**
 * Columns of an ability read once, as a player is set up and before it knows any technology (CvPlayer.cpp 581-629): never
 * given when the ability starts at a technology, and kept when it stops at one (CvTeam.cpp 6139-6142 reads the ability
 * again and none of these).
 */
const ABILITY_COLUMNS_ONCE = [
  'LevelExperienceModifier', 'WonderProductionModifier', 'MaxGlobalBuildingProductionModifier', 'MaxTeamBuildingProductionModifier', 'MaxPlayerBuildingProductionModifier',
  'PlotBuyCostModifier', 'PlotCultureCostModifier', 'CityConnectionTradeRouteChange', 'ImprovementMaintenanceModifier', 'FreeBuilding',
] as const;

const buildingsOf = oncePerPass(civilizationBuildings);

/** The game's build actions that make an improvement. */
const buildsOf = (improvement: string) => Object.keys(BASE_MAIN.Builds?.rows ?? {}).filter((b) => BASE_MAIN.Builds!.rows[b]!.ImprovementType === improvement);

export const SETTINGS_RULES_ABILITIES: ItemRule[] = [
  {
    // CvBuildingClasses.cpp 625-661: every row is written into a list of 12 with no check.
    id: 'building.themingRoom',
    areas: ['building'],
    lists: ['Building_ThemingBonuses'],
    check: (view) => {
      const sets = view.rows('Building_ThemingBonuses').length;
      return sets <= THEMING_ROOM ? [] : [{ severity: 'error', field: view.fieldOfList('Building_ThemingBonuses'), message: `it has ${sets} theming bonuses, but the game has room for ${THEMING_ROOM} on a building: one more is written past the end of its list, which can crash the game as it loads. Remove ${sets - THEMING_ROOM}.` }];
    },
  },
  {
    // CvCultureClasses.cpp 4965-4978, 5205-5224: with no slots none is empty, and "same era" then reads the first of no works.
    id: 'building.themingNeedsSlots',
    areas: ['building'],
    columns: ['GreatWorkCount'],
    lists: ['Building_ThemingBonuses'],
    check: (view) =>
      view.rows('Building_ThemingBonuses').length === 0 || num(view.get('GreatWorkCount')) !== 0
        ? []
        : [{ severity: 'error', field: view.fieldOf('GreatWorkCount'), message: 'it has theming bonuses but no Great Work slots. The game then looks at the first of no works, and probably crashes once a city has it. Give it Great Work slots, or remove its theming bonuses.' }],
  },
  {
    // CvCity.cpp 12369-12432: asked only of a building unlocked by a belief, with a faith price of 1 or more.
    id: 'belief.buildingBoughtWithFaith',
    areas: ['belief'],
    lists: ['Belief_BuildingClassFaithPurchase'],
    check: (view) => {
      const out: RuleIssue[] = [];
      for (const r of view.rows('Belief_BuildingClassFaithPurchase')) {
        const cls = r.BuildingClassType;
        if (!set(cls)) continue;
        const type = buildingsOf(view).map((c) => c.buildingOf(cls)).find(set);
        const building = type ? viewOfType('Buildings', type, view.context) : undefined;
        if (!type || !building || (on(building.get('UnlockedByBelief')) && num(building.get('FaithCost')) > 0)) continue;
        out.push({
          severity: 'warning',
          field: view.fieldOfList('Belief_BuildingClassFaithPurchase'),
          row: view.component ? addedRowPlace(view.component, 'Belief_BuildingClassFaithPurchase', 'BuildingClassType', cls) : undefined,
          message: `${nameOf(type, view)} cannot be bought with faith yet: a building needs a ${box('Buildings', 'FaithCost')} of 15 or more and ${box('Buildings', 'UnlockedByBelief')} on. Set both on the building, or choose another.`,
        });
      }
      return out;
    },
  },
  {
    // AssignStartingPlots.lua 4656-4665: the list is read only for civilizations that start along the ocean.
    id: 'civilization.placedFirstNeedsCoast',
    areas: ['civilization'],
    lists: ['Civilization_Start_Place_First_Along_Ocean', 'Civilization_Start_Along_Ocean'],
    check: (view) =>
      !view.rows('Civilization_Start_Place_First_Along_Ocean').some((r) => on(r.PlaceFirst)) || view.rows('Civilization_Start_Along_Ocean').some((r) => on(r.StartAlongOcean))
        ? []
        : [{ severity: 'warning', field: view.fieldOfList('Civilization_Start_Place_First_Along_Ocean'), message: '“Placed first on the coast” does nothing for a civilization that does not start on the coast. Give it a start along the ocean too, or remove this.' }],
  },
  {
    // CvPlot.cpp 8757-8790: what the build action clears it still clears. A new improvement's own build keeps its features (generate/improvement.ts).
    id: 'improvement.featureStillCleared',
    areas: ['improvement'],
    lists: ['Improvement_ValidFeatures'],
    check: (view) => {
      if (view.mode !== 'existing' || !view.ownType) return [];
      const cleared = new Set(buildsOf(view.ownType).flatMap((b) => gameRowView('build', b, view.context).rows('BuildFeatures')).filter((r) => on(r.Remove)).map((r) => String(r.FeatureType)));
      return (view.ownEdit('Improvement_ValidFeatures')?.added ?? [])
        .filter((r) => cleared.has(String(r.FeatureType)))
        .map((r) => ({
          severity: 'warning' as const,
          field: view.fieldOfList('Improvement_ValidFeatures'),
          row: view.component ? addedRowPlace(view.component, 'Improvement_ValidFeatures', 'FeatureType', String(r.FeatureType)) : undefined,
          message: `it can be built on ${nameOf(String(r.FeatureType), view)} now, but its worker action still clears that first, so it does not stay. To keep it, change that build action too, or make a new improvement.`,
        }));
    },
  },
  {
    // CvTraitClasses.cpp 3018-3045: the extra units come only after the chance is won.
    id: 'trait.extraBarbariansNeedChance',
    areas: ['civilization', 'trait'],
    columns: ['LandBarbarianConversionExtraUnits', 'LandBarbarianConversionPercent'],
    check: (view) => {
      const t = abilityTable(view);
      if (!t || num(view.value(t, 'LandBarbarianConversionExtraUnits')) <= 0 || num(view.value(t, 'LandBarbarianConversionPercent')) > 0) return [];
      return [{ severity: 'warning', field: view.fieldOf('LandBarbarianConversionPercent', t), message: `${box(t, 'LandBarbarianConversionExtraUnits')} does nothing while ${box(t, 'LandBarbarianConversionPercent')} is 0. Give that box a number.` }];
    },
  },
  {
    // CvUnit.cpp 15490-15510: compared with the improvement of each tile near by, and "none" is what a bare tile has.
    id: 'trait.improvementBonusNeedsOne',
    areas: ['civilization', 'trait'],
    columns: ['NearbyImprovementCombatBonus', 'CombatBonusImprovement'],
    check: (view) => {
      const t = abilityTable(view);
      if (!t || num(view.value(t, 'NearbyImprovementCombatBonus')) === 0 || set(view.value(t, 'CombatBonusImprovement'))) return [];
      return [{ severity: 'error', field: view.fieldOf('CombatBonusImprovement', t), message: `it gives a combat bonus near an improvement but names none, and the game may then count every tile without an improvement. Choose one under ${box(t, 'CombatBonusImprovement')}.` }];
    },
  },
  {
    // CvTraitClasses.cpp 2140-2163: the game stops at the first ability on its list that has the calendar.
    id: 'trait.mayaCalendarIsTheirs',
    areas: ['civilization', 'trait'],
    columns: ['MayaCalendarBonuses'],
    byOwnType: 'whose ability it is is asked of the item: only the Maya’s own has a calendar that works',
    check: (view) => {
      const t = abilityTable(view);
      if (!t || !on(view.value(t, 'MayaCalendarBonuses')) || (view.mode === 'existing' && view.ownType === 'TRAIT_LONG_COUNT')) return [];
      return [{ severity: 'warning', field: view.fieldOf('MayaCalendarBonuses', t), message: 'the calendar works only for the first ability in the game that has it, which is the Maya’s. This one either gets nothing or takes it away from the Maya. Turn it off here.' }];
    },
  },
  {
    id: 'trait.givenOnceAtStart',
    areas: ['civilization', 'trait'],
    columns: ['PrereqTech', 'ObsoleteTech', ...ABILITY_COLUMNS_ONCE],
    check: (view) => {
      const t = abilityTable(view);
      if (!t) return [];
      const start = view.value(t, 'PrereqTech');
      const stop = view.value(t, 'ObsoleteTech');
      const had = ABILITY_COLUMNS_ONCE.filter((c) => (c === 'FreeBuilding' ? set(view.value(t, c)) : num(view.value(t, c)) !== 0)).map((c) => box(t, c));
      if (had.length === 0 || (!set(start) && !set(stop))) return [];
      const each = had.length === 1 ? 'it' : 'them';
      const message = set(start)
        ? `the game gives ${andList(had)} once, as a game starts, but this ability only starts working at ${nameOf(start, view)}, so you never get ${each}. Clear ${box(t, 'PrereqTech')}, or use other effects.`
        : `the game gives ${andList(had)} once, as a game starts, and never takes ${each} away, so you keep ${each} after the ability stops working at ${nameOf(String(stop), view)}.`;
      return [{ severity: 'warning', field: view.fieldOf(set(start) ? 'PrereqTech' : 'ObsoleteTech', t), message }];
    },
  },
  {
    // CvPlot.cpp 10221-10255: for a ship the water beside the city must hold a resource; for any other unit the test is the wrong way round.
    id: 'unit.resourceTestIsForShips',
    areas: ['unit'],
    columns: ['PrereqResources', 'Domain'],
    check: (view) =>
      !on(view.get('PrereqResources')) || view.get('Domain') === 'DOMAIN_SEA'
        ? []
        : [{ severity: 'warning', field: view.fieldOf('PrereqResources'), message: `${box('Units', 'PrereqResources')} is only for ships. For any other unit the game asks the opposite: it can be built only on a landmass with no resource at all, so almost nowhere. Turn it off.` }],
  },
  {
    // CvUnit.cpp 12473-12519: the room comes only from promotions (CargoChange).
    id: 'unit.cargoNeedsRoom',
    areas: ['unit'],
    columns: ['SpecialCargo', 'DomainCargo'],
    lists: ['Unit_FreePromotions'],
    check: (view) => {
      const column = ['SpecialCargo', 'DomainCargo'].find((c) => set(view.get(c)));
      if (!column) return [];
      const room = view.rows('Unit_FreePromotions').some((r) => num(viewOfType('UnitPromotions', String(r.PromotionType), view.context)?.get('CargoChange')) > 0);
      return room ? [] : [{ severity: 'warning', field: view.fieldOfList('Unit_FreePromotions'), message: `it says what it can carry (${box('Units', column)}) but has no room for any: the room comes from a promotion. Add one such as “Can Carry 2 Cargo”, which the Carrier has, to “${childTableSpec('Unit_FreePromotions')!.label}”.` }];
    },
  },
  {
    // UnitPanel.lua 1134-1280 writes its own words for these before it comes to the action's.
    id: 'unitAction.wordsReplaced',
    areas: ['unitAction'],
    texts: ['Help'],
    byOwnType: 'which action it is is asked of the item: the unit panel writes its own words for some',
    check: (view) =>
      view.ownType && UNIT_ACTION_WORDS_REPLACED.has(view.ownType) && view.component?.texts?.Help?.trim()
        ? [{ severity: 'warning', field: textKey('Help'), message: `its new help is never shown. ${UNIT_ACTION_WORDS_WHY}` }]
        : [],
  },
];
