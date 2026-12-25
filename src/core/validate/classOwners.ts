/**
 * Gifts of a unit or a building nobody checks: the game gives a kind (a unit class, a building class) and each player
 * gets its own version of it (CvCivilizationInfo::getCivilizationUnits, getCivilizationBuildings, CvInfos.cpp
 * 2161-2175). A player with none gets -1. City-states have no Scout, Caravan, Cargo Ship, Archaeologist, Carrier, Atomic Bomb
 * or Nuclear Missile and no
 * wonder, national wonder or guild; the Galley is the barbarians' alone; a unit of this mod for one civilization only is
 * nobody else's.
 *
 * Four places use that -1 with no check, which crashes the game or writes outside its lists:
 * - a building's free units, CvCity::processBuilding (CvCity.cpp 5747-5752: GetEntry(-1)->IsFoundReligion());
 * - a building's free building in every city, CvPlayer::processBuilding (CvPlayer.cpp 8214-8217, 17949-17980), also run
 *   for whoever captures the building;
 * - a policy's free units (CvPlayer.cpp 21267-21283: IsFound() on a unit that is not there);
 * - a unique ability's free unit (CvPlayer.cpp 1359-1360, CvTeam.cpp 6151-6152).
 *
 * The rest are checked and give nothing: a free building in this city (CvCity.cpp 5809), the first to research a
 * technology and a Great Person's points (CvCityCitizens.cpp 2428-2431), a World Congress reward (CvVotingClasses.cpp
 * 6221), an ancient ruin (CvPlayer.cpp 5745, 6251, 6327), a civilization's starting units (1336) and buildings
 * (CvCity.cpp 536). An era's and a difficulty's starting units are picked among those the player has (CvPlayer.cpp
 * 1414-1482). A unique ability's or a policy's free building, and a World Congress reward's, is that very building,
 * whoever gets it (CvPlayer.cpp 625, 2340-2370; CvVotingClasses.cpp 6150).
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { oncePerPass, unitClassOfType, gameRowView, type ItemView } from '../itemView';
import { DB_BUILDING_CLASSES, DB_BUILDINGS, DB_CIVILIZATIONS, DB_UNIT_CLASSES } from '../schema/civ5db.generated';
import { columnLabel } from '../schema/tableFields';
import { componentTypeName } from '../ids';
import { andList, possessive } from '../format';
import { isNew } from '../types';
import { addedRowPlace } from './childRows';
import { civilizationUnits, unitClassDefaults } from './freeOnlyAndUpgradeRules';
import { civilizationBuildings } from './otherSettingsRules';
import { isYes as on } from '../yes';
import { set } from '../cells';

const CITY_STATES = 'CIVILIZATION_MINOR';
const BARBARIANS = 'CIVILIZATION_BARBARIAN';

/** The unit city-states or the barbarians have of each class, as {@link civilizationUnits} is for the civilizations. */
const othersUnits = oncePerPass((view): ReadonlyMap<string, (cls: string) => string | null | undefined> => {
  const defaults = unitClassDefaults(view);
  return new Map(
    [CITY_STATES, BARBARIANS].map((type) => {
      const own = new Map(gameRowView('civilization', type, view.context).rows('Civilization_UnitClassOverrides').map((r) => [String(r.UnitClassType), set(r.UnitType) ? r.UnitType : null]));
      return [type, (cls: string) => (own.has(cls) ? own.get(cls) : defaults.get(cls))];
    })
  );
});
const buildingsOf = oncePerPass(civilizationBuildings);

/** This mod's item whose class it is, or the game's class, in words. */
function classWords(cls: string, view: ItemView): string {
  const own = (view.project?.components ?? []).find((c) => (isNew(c, 'unit') && componentTypeName('unitClass', c, view.prefix) === cls) || (isNew(c, 'building') && componentTypeName('buildingClass', c, view.prefix) === cls));
  return own?.name.trim() || DB_UNIT_CLASSES.find((c) => c.type === cls)?.label || DB_BUILDING_CLASSES.find((c) => c.type === cls)?.label || cls;
}

/** A unit class known here at all: one another mod adds is not judged. */
const knownUnitClass = (cls: string, view: ItemView) => unitClassDefaults(view).has(cls);

interface Holders {
  /** The civilizations asked about that have none of the class. */
  without: { civ: string; name: string }[];
  /** Every civilization that has one. */
  having: { civ: string; name: string }[];
}
/** Which of the civilizations `among` (all, when absent) have a unit of the class. */
function unitHolders(cls: string, view: ItemView, among?: ReadonlySet<string>): Holders {
  const all = civilizationUnits(view);
  const has = (c: (typeof all)[number]) => !!c.unitOf(cls);
  return { without: all.filter((c) => (!among || among.has(c.civ)) && !has(c)), having: all.filter(has) };
}

/** Who has the kind, or who lacks it, and what to do instead: "only Otter Empire has the River Guard", "Rome has no Swordsman". */
function whoHasIt(cls: string, held: Holders, view: ItemView): { who: string; instead: string } {
  const name = classWords(cls, view);
  if (held.having.length === 0) return { who: `no civilization has the ${name}, only the barbarians`, instead: 'Choose another unit.' };
  // When most have it, those that do not are the ones to name.
  if (held.having.length > 3) return { who: `${andList(held.without.slice(0, 3).map((c) => c.name))} ${held.without.length === 1 ? 'has' : 'have'} no ${name}`, instead: 'Choose another unit.' };
  const names = andList(held.having.map((c) => c.name));
  return {
    who: `only ${names} ${held.having.length === 1 ? 'has' : 'have'} the ${name}`,
    instead: `Choose another unit, or give it through ${possessive(names)} own unique ability (“Free unit”) or its starting units.`,
  };
}

/** Who can have this building: the civilizations whose building of its kind it is, and whether city-states can build it. */
function buildersOf(view: ItemView): { civs: Set<string>; cityStates: boolean; freeOnly: boolean; wonder: boolean } {
  const cls = view.get('BuildingClass');
  const own = view.ownType;
  const holders = set(cls) && own ? buildingsOf(view).filter((c) => c.buildingOf(cls) === own) : [];
  const c = view.component;
  const mode = c && view.mode === 'new' && isNew(c, 'building') ? c.ext.availability.mode : undefined;
  // Cost -1 is never built; a policy branch, a victory or a belief it needs is no city-state's (CvPlayer.cpp 6991-7056).
  const built = Number(view.get('Cost') ?? 0) !== -1 && !set(view.get('PolicyBranchType')) && !set(view.get('VictoryPrereq')) && !on(view.get('UnlockedByBelief'));
  return {
    civs: new Set(holders.map((h) => h.civ).filter((t) => t !== CITY_STATES && t !== BARBARIANS)),
    cityStates: built && holders.some((h) => h.civ === CITY_STATES),
    freeOnly: mode === 'freeOnly',
    // The game's own wonders are kept from city-states; this mod's are not, but few city-states finish one.
    wonder: mode === 'wonder' || mode === 'national',
  };
}

const CITY_STATE_FIX = 'or let only one civilization build this (who can build it)';

/** A list or box that gives a unit after a check, so a player with none of it gets nothing: where it is, and what happens to such a player. */
const GIVES_NOTHING: readonly { area: string; table: string; column: string; result: string }[] = [
  { area: 'technology', table: 'Technologies', column: 'FirstFreeUnitClass', result: 'that is first to research this gets no unit' },
  { area: 'leagueReward', table: 'LeagueProjectRewards', column: 'FreeUnitClass', result: 'that earns this reward gets no unit' },
  { area: 'goodyHut', table: 'GoodyHuts', column: 'UnitClass', result: 'never gets this reward' },
  { area: 'specialist', table: 'Specialists', column: 'GreatPeopleUnitClass', result: 'gets no Great Person for the points' },
  { area: 'unit', table: 'Units', column: 'Capture', result: 'that captures this unit gets nothing' },
];

export const CLASS_OWNER_RULES: ItemRule[] = [
  {
    id: 'building.freeUnitsOwned',
    areas: ['building'],
    columns: ['Cost'],
    lists: ['Building_FreeUnits'],
    byOwnType: 'who can build it is asked of the item: a copy of Petra can be built by city-states, which Petra cannot',
    check: (view) => {
      const out: RuleIssue[] = [];
      const who = buildersOf(view);
      const field = view.fieldOfList('Building_FreeUnits');
      for (const r of view.rows('Building_FreeUnits')) {
        const cls = set(r.UnitType) ? unitClassOfType(r.UnitType, view.context) : undefined;
        if (!cls || !knownUnitClass(cls, view) || Number(r.NumUnits ?? 1) <= 0) continue;
        const row = view.component ? addedRowPlace(view.component, 'Building_FreeUnits', 'UnitType', String(r.UnitType)) : undefined;
        const held = unitHolders(cls, view, who.civs);
        if (held.without.length > 0) {
          const { who: has, instead } = whoHasIt(cls, held, view);
          out.push({ severity: who.freeOnly ? 'warning' : 'error', field, row, message: `${has}, and the game crashes when a civilization without it ${who.freeOnly ? 'is given' : 'finishes'} this building. ${instead}` });
        } else if (who.cityStates && !othersUnits(view).get(CITY_STATES)!(cls)) {
          out.push({
            severity: who.wonder ? 'warning' : 'error',
            field,
            row,
            message: `city-states have no ${classWords(cls, view)}, and the game will probably crash when a city-state finishes this building. Choose another unit, ${CITY_STATE_FIX}.`,
          });
        }
      }
      return out;
    },
  },
  {
    id: 'building.freeBuildingOwned',
    areas: ['building'],
    columns: ['FreeBuilding', 'Cost'],
    byOwnType: 'who can build it is asked of the item, as for its free units',
    check: (view) => {
      const cls = view.get('FreeBuilding');
      if (!set(cls)) return [];
      const who = buildersOf(view);
      const all = buildingsOf(view);
      const missing = (type: string) => all.some((c) => c.civ === type && !c.buildingOf(cls));
      // A kind another mod adds is not judged: nobody has it here.
      if (all.every((c) => !c.buildingOf(cls))) return [];
      const field = view.fieldOf('FreeBuilding');
      const name = classWords(cls, view);
      const without = all.filter((c) => who.civs.has(c.civ) && !c.buildingOf(cls));
      if (without.length > 0) return [{ severity: 'error', field, message: `${andList(without.slice(0, 3).map((c) => c.name))} ${without.length === 1 ? 'has' : 'have'} no ${name}, and the game breaks when a civilization without it finishes this building. Choose another building.` }];
      if (!missing(CITY_STATES)) return [];
      // A world wonder stays standing for whoever captures its city, and gives its free building again (CvPlayer.cpp 2376-2421).
      const captured = view.mode === 'new' ? who.wonder : DB_BUILDINGS.find((b) => b.type === view.ownType)?.kind === 'worldWonder';
      if (!who.cityStates && !captured) return [];
      return [
        {
          severity: who.cityStates && !who.wonder ? 'error' : 'warning',
          field,
          message: `city-states have no ${name} (nor any wonder, national wonder or guild), and the game will probably crash or break the save when a city-state ${who.cityStates ? 'finishes' : 'captures a city with'} this building. Choose an ordinary building, ${CITY_STATE_FIX}.`,
        },
      ];
    },
  },
  {
    id: 'policy.freeUnitsOwned',
    areas: ['policy'],
    lists: ['Policy_FreeUnitClasses'],
    columns: ['IncludesOneShotFreeUnits'],
    check: (view) => {
      const out: RuleIssue[] = [];
      for (const r of view.rows('Policy_FreeUnitClasses')) {
        const cls = r.UnitClassType;
        if (!set(cls) || !knownUnitClass(cls, view) || Number(r.Count ?? 1) <= 0) continue;
        const held = unitHolders(cls, view);
        if (held.without.length === 0) continue;
        const { who, instead } = whoHasIt(cls, held, view);
        const row = view.component ? addedRowPlace(view.component, 'Policy_FreeUnitClasses', 'UnitClassType', cls) : undefined;
        // Read only with the box on (CvPlayer.cpp 21241); off, nothing comes and nothing breaks.
        const read = on(view.get('IncludesOneShotFreeUnits'));
        out.push({ severity: read ? 'error' : 'warning', field: view.fieldOfList('Policy_FreeUnitClasses'), row, message: `${who}, and the game crashes when a civilization without it adopts this policy. ${instead}` });
      }
      return out;
    },
  },
  {
    id: 'trait.freeUnitOwned',
    areas: ['civilization', 'trait'],
    columns: ['FreeUnit'],
    byOwnType: 'which civilization has the ability is asked of the item',
    check: (view) => {
      const table = view.mode === 'new' ? 'Traits' : view.table;
      if (table !== 'Traits') return [];
      const cls = view.value(table, 'FreeUnit');
      if (!set(cls) || !knownUnitClass(cls, view)) return [];
      // The civilizations with the ability: this new one, or those whose leader has the game's, as this mod leaves them.
      const civs = new Set(
        view.mode === 'new'
          ? [view.ownType ?? '']
          : DB_CIVILIZATIONS.filter((c) => c.leader && gameRowView('leader', c.leader, view.context).rows('Leader_Traits').some((r) => r.TraitType === view.ownType)).map((c) => c.type)
      );
      const held = unitHolders(cls, view, civs);
      if (held.without.length === 0) return [];
      const { who } = whoHasIt(cls, held, view);
      return [{ severity: 'error', field: view.fieldOf('FreeUnit', table), message: `the free unit is one ${andList(held.without.map((c) => c.name))} cannot have: ${who}. The game crashes when it gives it. Choose another unit.` }];
    },
  },
  {
    id: 'civilization.startingUnitsOwned',
    areas: ['civilization'],
    lists: ['Civilization_FreeUnits'],
    byOwnType: 'which units the civilization has is asked of the item',
    check: (view) => {
      const out: RuleIssue[] = [];
      for (const r of view.rows('Civilization_FreeUnits')) {
        const cls = r.UnitClassType;
        if (!set(cls) || !knownUnitClass(cls, view)) continue;
        const held = unitHolders(cls, view, new Set([view.ownType ?? '']));
        if (held.without.length === 0) continue;
        out.push({ severity: 'warning', field: view.fieldOfList('Civilization_FreeUnits'), message: `${whoHasIt(cls, held, view).who}, so this civilization does not start with it. Choose another unit.` });
      }
      return out;
    },
  },
  {
    id: 'gift.unitNotEveryones',
    areas: GIVES_NOTHING.map((g) => g.area),
    columns: GIVES_NOTHING.map((g) => g.column),
    check: (view) => {
      const gift = GIVES_NOTHING.find((g) => g.area === view.area && g.table === view.table);
      const cls = gift && view.get(gift.column);
      if (!gift || !set(cls) || !knownUnitClass(cls, view)) return [];
      const held = unitHolders(cls, view);
      if (held.without.length === 0) return [];
      return [{ severity: 'warning', field: view.fieldOf(gift.column), message: `“${columnLabel(gift.table, gift.column)}”: ${whoHasIt(cls, held, view).who}, so ${held.having.length === 0 ? 'a civilization' : held.having.length > 3 ? 'a civilization without it' : 'any other civilization'} ${gift.result}. Choose another unit if everyone should get one.` }];
    },
  },
  {
    // CvPlayer.cpp 6325-6327: the barbarians' own unit of the kind; they have none of most.
    id: 'goodyHut.barbariansHaveIt',
    areas: ['goodyHut'],
    columns: ['BarbarianUnitClass'],
    check: (view) => {
      const cls = view.get('BarbarianUnitClass');
      if (!set(cls) || !knownUnitClass(cls, view) || othersUnits(view).get(BARBARIANS)!(cls)) return [];
      return [{ severity: 'warning', field: view.fieldOf('BarbarianUnitClass'), message: `the barbarians have no ${classWords(cls, view)}, so none appear. Choose a unit they have, such as the Warrior, Archer, Spearman or Swordsman.` }];
    },
  },
];
