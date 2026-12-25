/**
 * Child tables a civilization writes for its unique ability and its start. No
 * clone copies these, so each spec is whole. The civilization generator writes
 * the rows in its XML (src/core/generate/civilization.ts), with the parent
 * named by column: `TraitType` for the unique ability, `CivilizationType` for
 * the civilization.
 */

import { signedNumber, unitsOf } from '../../format';
import { BUILDING_CLASSES, PROMOTIONS, RESOURCES, TECHS, UNIT_AIS, UNIT_CLASSES, UNIT_COMBATS, YIELDS } from '../tableFields/choices';
import type { CitedValue } from '../tableFields/types';
import type { ChildTableSpecPatch, NeededContext } from './types';
import { CITY_RATE_YIELDS, someYields } from './someYields';
import type { ChildRow } from '../../types';
import { TECHNOLOGIES } from '../civ5data';
import { DB_BUILDINGS, DB_BUILDS, DB_IMPROVEMENTS, DB_UNITS } from '../civ5db.generated';
import { componentTypeName } from '../../ids';
import { isNew, isTweak } from '../../types';
import { isYes } from '../../yes';

const unitType = { column: 'UnitCombatType', label: 'Combat type', kind: 'ref' as const, ref: UNIT_COMBATS, refTable: 'UnitCombatInfos' };

const yieldColumn = { column: 'YieldType', label: 'Yield', kind: 'ref' as const, ref: YIELDS };

/** The list's one amount. */
const amount = (label: string, kind: 'number' | 'percent' = 'number') => ({ column: 'Yield', label, kind, required: true });

/**
 * The technologies `tech` needs, all the way back, as this mod leaves the tree:
 * a game technology's needs (less and plus what a change to it edits), a
 * technology this mod makes, and every technology of this mod that "leads to"
 * it. Not "one of these", which leaves other ways in.
 */
function needsAllOf(tech: string, item: NeededContext): Set<string> {
  const components = item.project?.components ?? [];
  const prereqsOf = (t: string): string[] => {
    // What the technology ends with: this mod's own, or the game's after this mod's changes.
    const needs = (item.viewOf('Technologies', t)?.rows('Technology_PrereqTechs') ?? []).map((r) => String(r.PrereqTech));
    const ledFrom = components.filter((x) => isNew(x, 'technology') && (x.ext.leadsTo ?? []).includes(t)).map((x) => item.typeOf(x) ?? '');
    return [...needs, ...ledFrom].filter(Boolean);
  };
  const out = new Set<string>();
  const todo = [tech];
  while (todo.length > 0) {
    const t = todo.pop()!;
    if (out.has(t)) continue;
    out.add(t);
    todo.push(...prereqsOf(t));
  }
  return out;
}

/**
 * Barring a technology this civilization's own ability or unique items wait for (or one they can only be reached
 * through), or one it starts with: a new civilization, or a change to one of the game's.
 */
function disabledTechWarning(row: ChildRow, item: NeededContext): string | undefined {
  const c = item.component;
  const tech = typeof row.TechType === 'string' ? row.TechType : '';
  if (item.view.area !== 'civilization' || !tech) return undefined;
  // Its starting technologies are given without the check (ability-and-improvement-lists.md, Civilization_DisableTechs; civilization-starts.md FT1).
  if (item.endRows('Civilization_FreeTechs').some((r) => r.TechType === tech)) {
    return `this civilization starts with ${techWords(tech)}, so this does nothing.`;
  }
  const blocks = (target: unknown) => typeof target === 'string' && target !== '' && needsAllOf(target, item).has(tech);
  // "this technology" when it is the very one, "a technology that needs this one" further down the tree.
  const which = (target: unknown) => (target === tech ? 'this technology' : 'a technology that needs this one');
  // Its ability, as it ends: a new civilization's own, or a game one's after this mod's changes to it.
  const start = item.view.value('Traits', 'PrereqTech');
  const freeUnitTech = item.view.value('Traits', 'FreeUnitPrereqTech');
  if (blocks(start)) return `its unique ability starts working at ${which(start)}, so the ability would never work.`;
  if (blocks(freeUnitTech)) return `its unique ability gives a free unit at ${which(freeUnitTech)}, so the unit would never come.`;
  // Its unique items with the technology each needs: this mod's for a new civilization; a game civilization's unique units and buildings.
  // Where its unique items are said is not the same in both modes (a new civilization's are this mod's items that name it).
  const uniques: { name: string; tech: unknown }[] =
    item.mode === 'new'
      ? (item.project?.components ?? [])
          .filter((x) => (isNew(x, 'unit') || isNew(x, 'building') || isNew(x, 'improvement')) && (x.ext.availability.mode === 'unique' || x.ext.availability.mode === 'exclusive') && x.ext.availability.civilizationComponentId === c.id)
          // A unit's or building's technology (its own, else its base's); an improvement's is the technology its build action needs.
          .map((x) => ({ name: x.name.trim() || 'a unique item', tech: isNew(x, 'improvement') ? x.ext.prereqTech || undefined : item.valueOf(x, 'PrereqTech') }))
      : [
          ...item.endRows('Civilization_UnitClassOverrides').map((r) => uniqueOf(item, 'Units', r.UnitType)),
          ...item.endRows('Civilization_BuildingClassOverrides').map((r) => uniqueOf(item, 'Buildings', r.BuildingType)),
          ...gameUniqueImprovements(item, item.view.ownType ?? ''),
        ].filter((u): u is { name: string; tech: unknown } => !!u);
  const stuck = uniques.filter((x) => blocks(x.tech));
  if (stuck.length > 0) {
    // Those that need this very technology, then those that need one after it.
    const said = (list: typeof stuck, what: string) => (list.length ? [`${list.map((x) => x.name).join(' and ')} ${list.length === 1 ? 'needs' : 'need'} ${what}`] : []);
    const parts = [...said(stuck.filter((x) => x.tech === tech), 'this technology'), ...said(stuck.filter((x) => x.tech !== tech), 'a technology that needs this one')];
    return `${parts.join(', and ')}, so ${stuck.length === 1 ? 'it' : 'they'} could never be made.`;
  }
  return undefined;
}

/** A unique unit or building a game civilization ends with, by name, with the technology it needs (this mod's own, or the game's after this mod's changes). */
function uniqueOf(item: NeededContext, table: 'Units' | 'Buildings', type: unknown): { name: string; tech: unknown } | undefined {
  if (typeof type !== 'string' || !type) return undefined;
  const own = item.project?.components.find((x) => !isTweak(x) && item.typeOf(x) === type);
  if (own) return { name: own.name.trim() || 'a unique item', tech: item.valueOf(own, 'PrereqTech') };
  const tech = item.viewOf(table, type)?.get('PrereqTech');
  const name = (table === 'Units' ? DB_UNITS : DB_BUILDINGS).find((u) => u.type === type)?.label ?? type;
  return { name, tech };
}

/**
 * A game civilization's unique improvements (Improvements.CivilizationType is the civilization, after this mod's
 * changes to them), each with the technology its build action needs (Builds.PrereqTech, after this mod's changes):
 * the Inca's Terrace Farm needs Construction.
 */
function gameUniqueImprovements(item: NeededContext, civ: string): { name: string; tech: unknown }[] {
  return DB_IMPROVEMENTS.filter((i) => item.viewOf('Improvements', i.type)?.get('CivilizationType') === civ).flatMap((i) =>
    DB_BUILDS.filter((b) => b.improvement === i.type).map((b) => ({ name: i.label, tech: item.viewOf('Builds', b.type)?.get('PrereqTech') }))
  );
}

/** A technology's name in words. */
const techWords = (tech: string) => TECHNOLOGIES.find((t) => t.type === tech)?.label ?? tech;

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Trait_FreePromotionUnitCombats',
    make: 'promotion',
    add: 'Add a promotion for a combat type',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['UnitCombatType', 'PromotionType'],
    role: 'effect',
    label: 'Units of a type start with a promotion',
    hint: 'Every unit of the chosen type that this civilization trains starts with the promotion.\nEngland gives its ships Naval Movement; Songhai gives its land units Amphibious. For every unit that fights, tick every type under “Set starting promotions by combat type”. Workers, Settlers and Great People have no type, so no unique ability can give them a promotion.',
    bulk: { kind: 'byUnitCombat', summary: 'Set starting promotions by combat type' },
    columns: [unitType, { column: 'PromotionType', label: 'Promotion', kind: 'ref', ref: PROMOTIONS, refTable: 'UnitPromotions' }],
    describe: (_row, value) => `${unitsOf(value('UnitCombatType'))} start with ${value('PromotionType')}`,
  },
  {
    table: 'Trait_MovesChangeUnitCombats',
    add: 'Add a combat type',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['UnitCombatType'],
    role: 'effect',
    label: 'Extra movement by combat type',
    hint: 'Extra moves for every unit of the chosen type; Mongolia gives its mounted units 1.',
    columns: [unitType, { column: 'MovesChange', label: 'Extra moves', kind: 'number' }],
    describe: (row, value) => `${Number(row.MovesChange ?? 0) >= 0 ? '+' : ''}${row.MovesChange ?? 0} movement for ${unitsOf(value('UnitCombatType'))}`,
  },
  {
    table: 'Trait_MaintenanceModifierUnitCombats',
    add: 'Add a combat type',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['UnitCombatType'],
    role: 'effect',
    label: 'Cheaper upkeep by combat type',
    hint: 'Negative makes the gold upkeep of units of the chosen type cheaper: the Zulus use -50 for melee units.',
    columns: [unitType, { column: 'MaintenanceModifier', label: 'Upkeep', kind: 'percent' }],
    describe: (row, value) => `${Number(row.MaintenanceModifier ?? 0) >= 0 ? '+' : ''}${row.MaintenanceModifier ?? 0}% upkeep for ${unitsOf(value('UnitCombatType'))}`,
  },
  {
    table: 'Trait_ResourceQuantityModifiers',
    add: 'Add a resource',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['ResourceType'],
    role: 'effect',
    label: 'More of a resource',
    hint: 'Percent more of the resource: 100 doubles it, below 50 can be rounded down to nothing.\nRussia has 100 for Horses, Iron and Uranium. A luxury needs 100, as a tile holds 1. Below 0 does nothing.',
    columns: [
      { column: 'ResourceType', label: 'Resource', kind: 'ref', ref: RESOURCES, refTable: 'Resources' },
      { column: 'ResourceQuantityModifier', label: 'More', kind: 'percent' },
    ],
    describe: (row, value) => `${Number(row.ResourceQuantityModifier ?? 0) >= 0 ? '+' : ''}${row.ResourceQuantityModifier ?? 0}% ${value('ResourceType')}`,
  },
  {
    table: 'Trait_YieldChangesPerTradePartner',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['YieldType'],
    role: 'effect',
    label: 'Yields for each trade partner',
    hint: 'For each civilization or city-state you trade with, whichever side sends the route. Only gold and culture work.\nEach partner counts once, however many routes. Morocco gets 3 Gold and 1 Culture.',
    columns: [
      someYields(['YIELD_GOLD', 'YIELD_CULTURE'], 'the game reads only gold and culture in this list: every other yield gives nothing.'),
      { column: 'Yield', label: 'Amount', kind: 'number', required: true },
    ],
    describe: (row, value) => `${Number(row.Yield ?? 0) >= 0 ? '+' : ''}${row.Yield ?? 0} ${value('YieldType')} for each trade partner`,
  },
  {
    table: 'Trait_NoTrain',
    add: 'Add a unit',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['UnitClassType'],
    role: 'effect',
    label: 'Cannot train',
    hint: 'Units this civilization can never train. Venice cannot train Settlers.',
    columns: [{ column: 'UnitClassType', label: 'Unit', kind: 'ref', ref: UNIT_CLASSES, refTable: 'UnitClasses' }],
    describe: (_row, value) => `Cannot train ${value('UnitClassType')}`,
  },
  // How the game's code applies each list is in
  // docs/reference/game-code/ability-and-improvement-lists.md (CvTraitClasses.cpp, CvPlayer::init, CvPlot::calculateYield).
  {
    table: 'Trait_YieldChanges',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['YieldType'],
    role: 'effect',
    label: 'Extra yield in every city',
    hint: 'Added to the centre tile of every city you own, new and old, whatever the tile is.',
    columns: [yieldColumn, amount('Amount')],
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} in every city`,
    atGameStart: true,
  },
  {
    table: 'Trait_YieldModifiers',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['YieldType'],
    role: 'effect',
    label: 'Percent more of a yield in every city',
    hint: '10 means +10% in every city. Only food, production, gold and science work.\nIt is added to what buildings and policies give.',
    columns: [
      someYields(CITY_RATE_YIELDS, 'the game ignores culture and faith in this list; only food, production, gold and science work here.'),
      amount('More', 'percent'),
    ],
    describe: (row, value) => `${signedNumber(row.Yield)}% ${value('YieldType')} in every city`,
    atGameStart: true,
  },
  {
    table: 'Trait_YieldChangesStrategicResources',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['YieldType'],
    role: 'effect',
    label: 'Extra yield on strategic resource tiles',
    hint: 'For each tile with one you can see, worked by a city. Russia: +1 Production.\nIron and Horses, for example. It counts with or without an improvement.',
    columns: [yieldColumn, amount('Amount')],
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on strategic resource tiles`,
  },
  {
    table: 'Trait_YieldChangesNaturalWonder',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['YieldType'],
    role: 'effect',
    label: 'Extra yield on natural wonder tiles',
    hint: 'Added to every natural wonder tile inside your borders; it counts when a city works the tile.\n“Natural wonder yields (%)” in Natural wonders raises it further.',
    columns: [yieldColumn, amount('Amount')],
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on natural wonder tiles`,
  },
  {
    table: 'Trait_YieldChangesIncomingTradeRoute',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['YieldType'],
    role: 'effect',
    label: 'Gold for others who trade with you',
    hint: 'What the other civilization earns for each route it sends you. Morocco: 2.\nThey earn it every turn, and sea routes can pay more. You get nothing from it yourself.',
    columns: [
      someYields(['YIELD_GOLD'], 'the game ignores every yield but gold in this list.'),
      amount('Amount'),
    ],
    describe: (row) => `${signedNumber(row.Yield)} Gold for others, for each trade route they send to you`,
  },
  {
    table: 'Trait_ExtraYieldThresholds',
    add: 'Add a yield',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['YieldType'],
    role: 'effect',
    label: '+1 on tiles that already make plenty',
    hint: 'Every tile of yours that already makes at least this much of the yield makes 1 more.\nThe extra is the global rule “Extra yield on tiles at an ability’s yield threshold”, 1 unless a mod changes it; the number here is how much the tile needs first.',
    columns: [yieldColumn, { column: 'Yield', label: 'Tiles making at least', kind: 'number', required: true, min: 1 }],
    describe: (row, value) => `+1 ${value('YieldType')} on tiles making ${Number(row.Yield ?? 0)} or more`,
    atGameStart: true,
  },
  {
    table: 'Trait_FreeResourceFirstXCities',
    add: 'Add a resource',
    parent: 'TraitType',
    kinds: ['civilization'],
    key: ['ResourceType'],
    role: 'effect',
    label: 'A resource in your first cities',
    hint: 'Each of the first cities you found gets it on its own tile. Captured cities do not count.\nIt replaces any resource that was there. A resource stays hidden, and unused, until you have the technology that reveals it, as Iron needs Bronze Working. If the unique ability starts working at a technology, cities founded before it count towards the number but get nothing.',
    columns: [
      { column: 'ResourceType', label: 'Resource', kind: 'ref', ref: RESOURCES, refTable: 'Resources' },
      { column: 'ResourceQuantity', label: 'Amount', kind: 'number', required: true, min: 1, hint: 'How much of the resource: 1 for a luxury, more for a strategic resource such as Iron.' },
      { column: 'NumCities', label: 'First cities', kind: 'number', required: true, min: 1, hint: 'How many of the cities you found get it, counting from your first.' },
    ],
    describe: (row, value) => `${Number(row.ResourceQuantity ?? 0)} ${value('ResourceType')} in ${Number(row.NumCities) === 1 ? 'your first city' : `each of your first ${Number(row.NumCities ?? 0)} cities`}`,
    rowsWarning: {
      count: 1,
      why: 'every entry covers your first city, and a city tile holds one resource, so a city that two entries cover gets only one of them (the game decides which). Keep one entry, or expect that.',
    },
  },
  // The starting kit, as every civilization of the game has it (docs/reference/game-code/civilization-starts.md,
  // CvGame::initFreeState and CvPlayer::initFreeUnits): a Palace, Agriculture and one Settler, given only when a game is made.
  // The project crash risk: projects.md Part 3 (CvTeam::changeProjectCount reads the leader's capital unchecked).
  {
    table: 'Civilization_FreeBuildingClasses',
    add: 'Add a building',
    parent: 'CivilizationType',
    kinds: ['civilization'],
    key: ['BuildingClassType'],
    role: 'effect',
    label: 'Buildings in its first city',
    hint: /* game test G496 */ 'Given free in the first city only, wherever it is. The Palace is one. Others: not tried in a game yet.\nThe first city may be captured rather than founded. Each building comes as the civilization’s own version (its unique building, if it has one), with no technology, cost or place checked: a building that needs the coast is given inland too. A world wonder given here counts as built, so no one else can build it. Every civilization in the game gets the Palace.',
    columns: [{ column: 'BuildingClassType', label: 'Building', kind: 'ref', ref: BUILDING_CLASSES, refTable: 'BuildingClasses' }],
    describe: (_row, value) => `${value('BuildingClassType')} in its first city`,
    startsWith: () => [{ BuildingClassType: 'BUILDINGCLASS_PALACE' }],
    neededWhen: {
      when: () => true,
      counts: (row) => row.BuildingClassType === 'BUILDINGCLASS_PALACE',
      why: 'without the Palace it has no capital, and the game never makes one for it on its own: no Palace yields or defence, no gold from city connections, and no capital to take for a Domination win. Worse, when it finishes a project such as the Manhattan Project, the game reads its capital without checking there is one, so the game would probably crash. Keep the Palace.',
    },
  },
  {
    table: 'Civilization_FreeTechs',
    add: 'Add a technology',
    parent: 'CivilizationType',
    kinds: ['civilization'],
    key: ['TechType'],
    role: 'effect',
    label: 'Technologies it starts with',
    hint: 'Its teammates know them too. A later era’s technology moves it into that era.\nThe technologies that normally come before it are not needed. Every civilization in the game starts with Agriculture.',
    columns: [{ column: 'TechType', label: 'Technology', kind: 'ref', ref: TECHS, refTable: 'Technologies' }],
    describe: (_row, value) => value('TechType'),
    startsWith: () => [{ TechType: 'TECH_AGRICULTURE' }],
  },
  {
    table: 'Civilization_FreeUnits',
    make: 'unit',
    add: 'Add a unit',
    parent: 'CivilizationType',
    kinds: ['civilization'],
    key: ['UnitClassType'],
    role: 'effect',
    label: 'Units it starts with',
    hint: 'On top of what every player gets; two or three times as many in a later-era start.\nTwo Warriors become six in an Industrial start. Computer players get more on Deity. Every civilization in the game starts with one Settler.',
    columns: [
      { column: 'UnitClassType', label: 'Unit', kind: 'ref', ref: UNIT_CLASSES, refTable: 'UnitClasses' },
      { column: 'Count', label: 'How many', kind: 'number', required: true, min: 1 },
      {
        column: 'UnitAIType',
        label: 'How computer players use it',
        kind: 'ref',
        ref: UNIT_AIS,
        refTable: 'UnitAIInfos',
        required: true,
        hint: 'Settling for a Settler, working for a Worker, defending or attacking for soldiers. An entry without one is dropped.',
      },
    ],
    describe: (row, value) => `${value('UnitClassType')} ×${Number(row.Count ?? 0)}${row.UnitAIType && row.UnitAIType !== 'UNITAI_UNKNOWN' ? ` (${value('UnitAIType').toLowerCase()})` : ''}`,
    startsWith: () => [{ UnitClassType: 'UNITCLASS_SETTLER', Count: 1, UnitAIType: 'UNITAI_SETTLE' }],
    neededWhen: {
      when: () => true,
      // A unit that founds cities: the Settler, or this mod's unit based on one.
      counts: (row, item) => {
        if (Number(row.Count ?? 0) <= 0) return false;
        if (row.UnitClassType === 'UNITCLASS_SETTLER') return true;
        const own = item.project?.components.find((x) => isNew(x, 'unit') && x.ext.availability.mode !== 'unique' && componentTypeName('unitClass', x, item.prefix) === row.UnitClassType);
        return !!own && isYes(item.valueOf(own, 'Found'));
      },
      why: 'without a Settler it cannot found a city until it captures one or gets a unit that founds cities, and plays on only while it has units. Keep the Settler.',
    },
  },
  {
    // CvPlayerTechs::CanEverResearch; docs/reference/game-code/ability-and-improvement-lists.md.
    table: 'Civilization_DisableTechs',
    add: 'Add a technology',
    parent: 'CivilizationType',
    kinds: ['civilization'],
    key: ['TechType'],
    role: 'effect',
    label: 'Can never research',
    hint: 'This civilization can never research these technologies, nor anything it can only reach through them.\nA teammate can still research one for the team. No civilization of the game uses it.',
    columns: [{ column: 'TechType', label: 'Technology', kind: 'ref', ref: TECHS, refTable: 'Technologies' }],
    describe: (_row, value) => `Can never research ${value('TechType')}`,
    rowWarning: disabledTechWarning,
  },
  {
    table: 'Civilization_Start_Place_First_Along_Ocean',
    add: 'Add a coastal start placed first',
    parent: 'CivilizationType',
    kinds: ['civilization'],
    key: ['PlaceFirst'],
    role: 'effect',
    label: 'Placed first on the coast',
    hint: 'Only for a civilization that starts along the ocean; alone it does nothing.\nIts start is chosen before the other civilizations are placed. Only Venice uses it.',
    columns: [{ column: 'PlaceFirst', label: 'Placed first', kind: 'flag' }],
    describe: (row) => (Number(row.PlaceFirst) ? 'Placed first on the coast' : 'Not placed first on the coast'),
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Trait_FreePromotionUnitCombats', type: 'TRAIT_OCEAN_MOVEMENT', column: 'PromotionType', value: 'PROMOTION_OCEAN_MOVEMENT', where: { UnitCombatType: 'UNITCOMBAT_NAVALMELEE' } },
  { table: 'Trait_FreePromotionUnitCombats', type: 'TRAIT_AMPHIB_WARLORD', column: 'PromotionType', value: 'PROMOTION_AMPHIBIOUS', where: { UnitCombatType: 'UNITCOMBAT_MELEE' } },
  { table: 'Trait_MovesChangeUnitCombats', type: 'TRAIT_TERROR', column: 'MovesChange', value: 1, where: { UnitCombatType: 'UNITCOMBAT_MOUNTED' } },
  { table: 'Trait_MaintenanceModifierUnitCombats', type: 'TRAIT_BUFFALO_HORNS', column: 'MaintenanceModifier', value: -50, where: { UnitCombatType: 'UNITCOMBAT_MELEE' } },
  { table: 'Trait_ResourceQuantityModifiers', type: 'TRAIT_STRATEGIC_RICHES', column: 'ResourceQuantityModifier', value: 100, where: { ResourceType: 'RESOURCE_HORSE' } },
  { table: 'Trait_ResourceQuantityModifiers', type: 'TRAIT_STRATEGIC_RICHES', column: 'ResourceQuantityModifier', value: 100, where: { ResourceType: 'RESOURCE_IRON' } },
  { table: 'Trait_ResourceQuantityModifiers', type: 'TRAIT_STRATEGIC_RICHES', column: 'ResourceQuantityModifier', value: 100, where: { ResourceType: 'RESOURCE_URANIUM' } },
  { table: 'Trait_YieldChangesPerTradePartner', type: 'TRAIT_GATEWAY_AFRICA', column: 'Yield', value: 3, where: { YieldType: 'YIELD_GOLD' } },
  { table: 'Trait_YieldChangesPerTradePartner', type: 'TRAIT_GATEWAY_AFRICA', column: 'Yield', value: 1, where: { YieldType: 'YIELD_CULTURE' } },
  { table: 'Trait_NoTrain', type: 'TRAIT_SUPER_CITY_STATE', column: 'UnitClassType', value: 'UNITCLASS_SETTLER' },
  { table: 'Civilization_Start_Place_First_Along_Ocean', type: 'CIVILIZATION_VENICE', column: 'PlaceFirst', value: 1 },
  { table: 'Trait_YieldChangesStrategicResources', type: 'TRAIT_STRATEGIC_RICHES', column: 'Yield', value: 1, where: { YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Trait_YieldChangesIncomingTradeRoute', type: 'TRAIT_GATEWAY_AFRICA', column: 'Yield', value: 2, where: { YieldType: 'YIELD_GOLD' } },
];
