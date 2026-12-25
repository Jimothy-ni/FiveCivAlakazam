// @vitest-environment jsdom
/**
 * Beginner words: everything a beginner reads outside
 * the Files tab is in plain words. "What this mod does", Health and
 * Troubleshooting are rendered for every example project and for a project
 * with every kind (one built from defaults, one with most boxes filled in), and
 * their visible text, outside the "Technical details" folds, must hold no raw
 * Type (UNIT_SWORDSMAN), no game table name (Building_FreeUnits), no "SQL",
 * "XML", ".modinfo", "Lua", "clone" or "no-op", and no path of a generated
 * file (SQL/…, Art/….dds).
 *
 * Allowed: the "Technical details" folds (database names, files, tables live
 * there), the Files tab (not rendered here), the names of the game's log files
 * (Lua.log, xml.log), and "TXT_KEY_…" in the troubleshooting symptom, since
 * that is the code a player sees on screen.
 */

import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { click, mountApp, unmountAll, waitForFrame } from './support/renderer';
import { loadProject } from '../src/core/migrate';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import { humanizeColumn } from '../src/core/format';
import { hasTableWords, tableName, tables } from '../src/renderer/src/tableBrowser';
import { withChangeName } from './support/changeTexts';
import { newProject, newTweak } from '../src/core/factory';
import { readMapScriptInfo } from '../src/core/mapScriptInfo';
import { learnModAt } from '../src/main/otherModFiles';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import type { ModComponent, ModProject } from '../src/core/types';
import { abilityRowsEdit, flagEdit, flavourEdit, freeUnitsEdit, keyedYieldEdit, namesEdit, neededEdit, oneEdit, pickEdit, weightEdit, yieldEdit } from './support/lists';
import { type ComponentOfKind, type NewKind, type TweakComponent, type TweakTarget, isNew, isTweak, kindOf, withText } from '../src/core/types';

const ROOT = join(__dirname, '..');

/** Game tables whose names are not plain English words (with an underscore, or two words run together). */
const TABLE_NAMES = readdirSync(join(ROOT, 'docs/reference/civ5db'))
  .filter((f) => f.endsWith('.csv'))
  .map((f) => f.replace(/\.csv$/, ''))
  .filter((t) => t.includes('_') || /[a-z][A-Z]/.test(t));

/** What a line must not hold, each with the reason shown when it does. */
const BANNED: { why: string; test: (text: string) => string | null }[] = [
  { why: 'a raw Type', test: (t) => /\b[A-Z]{3,}_[A-Z_]+\b/.exec(t)?.[0] ?? null },
  { why: 'a table name', test: (t) => TABLE_NAMES.find((n) => new RegExp(`\\b${n}\\b`).test(t)) ?? null },
  { why: 'SQL', test: (t) => /\bSQL\b/.exec(t)?.[0] ?? null },
  { why: 'XML', test: (t) => /\bXML\b/.exec(t)?.[0] ?? null },
  { why: '.modinfo', test: (t) => /\.modinfo\b/i.exec(t)?.[0] ?? null },
  { why: 'Lua', test: (t) => /\bLua\b/.exec(t)?.[0] ?? null },
  { why: 'clone', test: (t) => /\bclon(e|ed|es|ing)\b/i.exec(t)?.[0] ?? null },
  { why: 'no-op', test: (t) => /\bno-ops?\b/i.exec(t)?.[0] ?? null },
  { why: 'a generated file path', test: (t) => /\b(?:SQL|XML|Art)\/\S+|\S+\.(?:sql|xml|dds)\b/i.exec(t)?.[0] ?? null },
];

/** The text a beginner reads: the panel with every "Technical details" fold taken out, log names and the on-screen text code allowed. */
function visibleWords(panel: Element): string[] {
  const copy = panel.cloneNode(true) as Element;
  for (const fold of Array.from(copy.querySelectorAll('details'))) {
    if (fold.querySelector(':scope > summary')?.textContent?.trim() === 'Technical details') fold.remove();
  }
  // Each line of the view on its own, so a failure names the line.
  const lines = Array.from(copy.querySelectorAll('li, p, h3, h4, summary, dt, dd, strong')).map((e) => e.textContent ?? '');
  return lines.map((l) => l.replace(/\b[\w]+\.log\b/g, 'LOG').replace(/TXT_KEY_…/g, 'CODE'));
}

function offences(panel: Element): string[] {
  const out = new Set<string>();
  for (const line of visibleWords(panel)) {
    for (const b of BANNED) {
      const hit = b.test(line);
      if (hit) out.add(`${b.why} (${hit}): ${line.slice(0, 160)}`);
    }
  }
  return [...out];
}

const VIEWS = ['What this mod does', 'Health', 'Troubleshooting'];

async function check(project: ModProject, label: string): Promise<string[]> {
  const c = await mountApp(project);
  await waitForFrame();
  const found: string[] = [];
  for (const view of VIEWS) {
    const tab = Array.from(c.querySelectorAll('#preview [role=tab]')).find((t) => t.textContent?.startsWith(view)) as HTMLElement;
    await click(tab);
    await waitForFrame();
    const panel = c.querySelector('#preview [role=tabpanel]')!;
    expect(panel.textContent!.length, `${label}: ${view} shows something`).toBeGreaterThan(20);
    found.push(...offences(panel).map((o) => `${label} › ${view}: ${o}`));
  }
  await unmountAll();
  return found;
}

function everyKind(): ModProject {
  const project = newProject('Every Kind', 'Words');
  for (const kind of COMPONENT_KINDS) project.components.push((COMPONENT_DEFS[kind].create as (n?: string) => ModComponent)(`Words ${kind}`));
  return project;
}

/** Every kind with most of its boxes filled in, so most explain lines are drawn. */
function everyKindFilled(): ModProject {
  const project = everyKind();
  const of = <K extends NewKind>(kind: K) => project.components.find((c) => isNew(c, kind)) as ComponentOfKind<K>;
  const civ = of('civilization');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Testtown']) };
  civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['Spy']) };
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_ENGLAND';
  civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: 'BUILDING_MONUMENT' };
  civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnit: 'UNITCLASS_WORKER' };
  civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnitPrereqTech: 'TECH_SAILING' };
  civ.ext.ability.columns = { WonderProductionModifier: 20 };
  civ.lists = { ...civ.lists, Trait_ImprovementYieldChanges: abilityRowsEdit('ImprovementType', 'improvementType', [{ improvementType: 'IMPROVEMENT_FARM', yieldType: 'YIELD_GOLD', amount: 1 }]) };
  civ.lists = { ...civ.lists, Trait_UnimprovedFeatureYieldChanges: abilityRowsEdit('FeatureType', 'featureType', [{ featureType: 'FEATURE_FOREST', yieldType: 'YIELD_FOOD', amount: 1 }]) };
  civ.lists = { ...civ.lists, Trait_SpecialistYieldChanges: abilityRowsEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_SCIENTIST', yieldType: 'YIELD_GOLD', amount: 1 }]) };
  civ.lists = { ...civ.lists, Trait_Terrains: abilityRowsEdit('TerrainType', 'terrainType', [{ terrainType: 'TERRAIN_TUNDRA', quantityModifier: 100 }], 'quantityModifier', 'StrategicResourceQuantityModifier') };
  civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_OFFENSE: 10 }) };
  civ.lists = { ...civ.lists, Leader_MajorCivApproachBiases: weightEdit('MajorCivApproachType', { MAJOR_CIV_APPROACH_WAR: 9 }) };
  civ.ext.leader.columns = { ...civ.ext.leader.columns, Boldness: 10 };
  civ.lists = { ...civ.lists, Civilization_Start_Along_River: flagEdit('StartAlongRiver', true) };
  civ.lists = { ...civ.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_HILLS']) };
  civ.lists = { ...civ.lists, Civilization_Religions: oneEdit('ReligionType', 'RELIGION_TAOISM') };
  const promo = of('promotion');
  civ.lists = { ...civ.lists, Trait_FreePromotionUnitCombats: { added: ['PROMOTION_DRILL_1', 'PROMOTION_WORDS_PROMOTION'].map((PromotionType) => ({ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType })) } };
  promo.ext.noPrereqOr = true;
  const unit = of('unit');
  unit.row = { ...unit.row, new: 'UNIT_ROMAN_LEGION' };
  unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
  unit.lists = { ...unit.lists, Unit_YieldFromKills: yieldEdit({ YIELD_SCIENCE: 5, YIELD_GOLD: 0 }) };
  const b = of('building');
  b.row = { ...b.row, new: 'BUILDING_STONEHENGE' };
  b.ext.availability = { mode: 'wonder' };
  b.texts = withText(b.texts, 'Quote', 'Words.');
  b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 3, YIELD_FAITH: 0 }) };
  b.lists = { ...b.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_GREAT_SCIENTIST' as string, count: 1 }]) };
  b.lists = { ...b.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
  b.lists = { ...b.lists, Building_TerrainYieldChanges: keyedYieldEdit('TerrainType', 'terrainType', [{ terrainType: 'TERRAIN_DESERT', yieldType: 'YIELD_GOLD', amount: 1 }]) };
  b.lists = { ...b.lists, Building_SeaPlotYieldChanges: yieldEdit({ YIELD_FOOD: 1 }) };
  b.columns = { ...b.columns, SpecialistType: 'SPECIALIST_SCIENTIST' };
  b.columns = { ...b.columns, SpecialistCount: 1 };
  b.columns = { ...b.columns, GreatWorkSlotType: 'GREAT_WORK_SLOT_LITERATURE' };
  b.columns = { ...b.columns, GreatWorkCount: 2 };
  b.lists = { ...b.lists, Building_LocalResourceOrs: pickEdit('ResourceType', ['RESOURCE_HORSE']) };
  b.lists = { ...b.lists, Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_LIBRARY']) };
  b.columns = { ...b.columns, FreeBuilding: 'BUILDINGCLASS_WALLS' };
  b.columns = { ...b.columns, EnhancedYieldTech: 'TECH_ARCHAEOLOGY' };
  b.lists = { ...b.lists, Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_CULTURE: 2 }) };
  b.columns = { ...b.columns, Water: 1 };
  const imp = of('improvement');
  imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
  imp.lists = { ...imp.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
  imp.ext.resourceTypes = ['RESOURCE_WHEAT'];
  imp.lists = { ...imp.lists, Improvement_Yields: yieldEdit({ YIELD_FOOD: 1 }) };
  imp.lists = { ...imp.lists, Improvement_TechYieldChanges: keyedYieldEdit('TechType', 'techType', [{ techType: 'TECH_ECONOMICS', yieldType: 'YIELD_GOLD', amount: 1 }]) };
  imp.ext.resourceYields = [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_GOLD', amount: 1 }];
  imp.ext.prereqTech = 'TECH_MINING';
  imp.columns = { ...imp.columns, HillsMakesValid: 1 };
  const res = of('resource');
  res.columns = { ...res.columns, ResourceClassType: 'RESOURCECLASS_LUXURY' };
  res.lists = { Resource_YieldChanges: yieldEdit({ YIELD_GOLD: 2, YIELD_FOOD: 0 }) };
  const tech = of('technology');
  tech.lists = { ...tech.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_SAILING']) };
  const unitTweak = project.components.find((c) => isTweak(c)) as TweakComponent;
  unitTweak.area = 'unit';
  unitTweak.row = { existing: 'UNIT_WARRIOR' };
  unitTweak.columns = { Combat: 12 };
  unitTweak.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }] } };
  const rules = newTweak('Rules');
  rules.area = 'defines';
  rules.row = { existing: '' };
  rules.columns = { GOLDEN_AGE_LENGTH: 15, MIN_CITY_RANGE: 4 };
  const bTweak = newTweak('Stone');
  bTweak.area = 'building';
  bTweak.row = { existing: 'BUILDING_STONE_WORKS' };
  bTweak.lists = {
    Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }], removed: [{ YieldType: 'YIELD_CULTURE' }] },
    Building_ResourceYieldChanges: { removed: [{ ResourceType: 'RESOURCE_STONE', YieldType: 'YIELD_PRODUCTION' }] },
    Building_FreeUnits: { added: [{ UnitType: 'UNIT_SETTLER', NumUnits: 2 }] },
    Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MONUMENT' }] },
  };
  // A change to the game's promotion whose "needs one of these first" list is emptied.
  const pTweak = newTweak('Shock');
  pTweak.area = 'promotion';
  pTweak.row = { existing: 'PROMOTION_SHOCK_2' };
  pTweak.ext.noPrereqOr = true;
  // Two encyclopedia pages, one naming the other in its related pages (written both ways: the other lists it as a row
  // of this mod's), and a change to a game page naming one (a raw code on screen).
  const page = of('concept');
  const other = { ...(COMPONENT_DEFS.concept.create as (n?: string) => ModComponent)('Second Page'), lists: { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_WORDS_CONCEPT' }] } } };
  const pageTweak = newTweak('Cities page');
  pageTweak.area = 'concept';
  pageTweak.row = { existing: 'CONCEPT_CITIES' };
  pageTweak.lists = { Concepts_RelatedConcept: { added: [{ RelatedConcept: 'CONCEPT_WORDS_CONCEPT' }] } };
  void page;
  // More kinds and change areas with their boxes and lists filled (the raw-code scan reaches them),
  // with a row each list warns about, so their problem notices are drawn too.
  const work = of('greatWork');
  work.texts = withText(work.texts, 'Quote', 'Here the apples never fail.');
  const faith = of('religion');
  faith.texts = withText(faith.texts, 'Civilopedia', 'The faith of the isle.');
  const focus = of('process');
  focus.lists = { ...focus.lists, Process_ProductionYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 20 }, { YieldType: 'YIELD_SCIENCE', Yield: -5 }] } };
  const road = newTweak('Faster road');
  road.area = 'route';
  road.row = { existing: 'ROUTE_ROAD' };
  road.columns = { Movement: 20 };
  road.lists = { Route_TechMovementChanges: { added: [{ TechType: 'TECH_ENGINEERING', MovementChange: 10 }] }, Route_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_WINE', Cost: 1 }] } };
  const research = newTweak('Research');
  research.area = 'process';
  research.row = { existing: 'PROCESS_RESEARCH' };
  research.lists = { Process_ProductionYields: { added: [{ YieldType: 'YIELD_FOOD', Yield: -10 }] } };
  // A belief based on one of Gods and Kings', and a change to it, with neither expansion that has it required: their
  // package warnings name the belief.
  const hunt = of('belief');
  hunt.row = { new: 'BELIEF_GODDESS_HUNT' };
  const huntTweak = newTweak('Hunt');
  huntTweak.area = 'belief';
  huntTweak.row = { existing: 'BELIEF_GODDESS_HUNT' };
  huntTweak.columns = { MinPopulation: 2 };
  // Combat types, ruin rewards and natural wonders with their lists filled (the raw-code scan reaches
  // them): a combat type able to take a promotion of this mod, which offers itself to the type from the other side; a ruin
  // reward on Prince, which a change to Prince takes out (one row both ways: an error notice); a change to a game unit
  // type, a game reward on another level and where a new map places Mt. Fuji.
  const mercs = of('unitCombat');
  const typeOf = (c: ModComponent) => componentTypeName(c.area as NewKind, c, normalizeTypePrefix(project.properties.typePrefix));
  const paid = { ...(COMPONENT_DEFS.promotion.create as (n?: string) => ModComponent)('Paid Well'), lists: { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: typeOf(mercs) }] } } };
  mercs.lists = { ...mercs.lists, UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }, { PromotionType: typeOf(of('promotion')) }] } };
  const gift = of('goodyHut');
  gift.texts = withText(gift.texts, 'Description', 'The ruins hold a gift!');
  gift.lists = { ...gift.lists, Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_PRINCE' }] } };
  const prince = newTweak('Prince');
  prince.area = 'handicap';
  prince.row = { existing: 'HANDICAP_PRINCE' };
  prince.lists = { HandicapInfo_Goodies: { removed: [{ GoodyType: typeOf(gift) }, { GoodyType: 'GOODY_CULTURE' }] } };
  const mounted = newTweak('Riders');
  mounted.area = 'unitCombat';
  mounted.row = { existing: 'UNITCOMBAT_MOUNTED' };
  mounted.lists = { UnitCombat_Promotions: { added: [{ PromotionType: 'PROMOTION_MORALE' }], removed: [{ PromotionType: 'PROMOTION_CHARGE' }] } };
  const hoard = newTweak('A hoard');
  hoard.area = 'goodyHut';
  hoard.row = { existing: 'GOODY_HIGH_GOLD' };
  hoard.columns = { Gold: 150, NumGoldRandRolls: 0 };
  hoard.lists = { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_KING' }] } };
  const fuji = newTweak('Fuji');
  fuji.area = 'naturalWonder';
  fuji.row = { existing: 'FEATURE_FUJI' };
  fuji.columns = { OccurrenceFrequency: 5, CoreTileCanBeAnyTerrainType: 0, CoreTileCanBeGrass: 1, CoreTileCanBeDesert: 1 };
  // The change areas of the fixed lists and the setup tables (the raw-code scan reaches them), each with a value
  // its area check warns about, so the notices are drawn too: yields, a unit action and automation button, a map size,
  // a game option of Brave New World (its package warning names it), the turn timer, a month and the river page.
  const fixed = (area: TweakComponent['area'], type: string, name: string, set: (t: TweakComponent) => void) => {
    const t = newTweak(name);
    t.area = area;
    t.row = { existing: type };
    set(t);
    return t;
  };
  const fixedLists = [
    fixed('yield', 'YIELD_PRODUCTION', 'Industry', (t) => (t.columns = { HillsChange: 1, PopulationChangeOffset: 2, GoldenAgeYieldThreshold: 2 })),
    fixed('yield', 'YIELD_CULTURE', 'Culture', (t) => (t.columns = { GoldenAgeYieldMod: 25 })),
    fixed('unitAction', 'MISSION_FORTIFY', 'Dig in', (t) => {
      t.columns = { HotKey: 'KB_J', CtrlDown: 1, IconAtlas: 'UNIT_ACTION_ATLAS', IconIndex: 5 };
      t.texts = withText(withChangeName(t, 'Dig in'), 'DisabledHelp', 'It cannot dig in here.');
    }),
    fixed('automation', 'AUTOMATE_EXPLORE', 'Scout ahead', (t) => (t.columns = { Visible: 1, OrderPriority: 5 })),
    fixed('worldSize', 'WORLDSIZE_STANDARD', 'Wide', (t) => (t.columns = { DefaultPlayers: 10, GridWidth: 140 })),
    fixed('gameOption', 'GAMEOPTION_NO_LEAGUES', 'Congress', (t) => (t.columns = { Visible: 1, SupportsSinglePlayer: 0, SupportsMultiplayer: 0 })),
    fixed('turnTimer', 'TURNTIMER_FAST', 'No time', (t) => (t.columns = { BaseTime: 0, CityResource: 0, UnitResource: 0 })),
    fixed('month', 'MONTH_MAY', 'Maia', (t) => (t.texts = withChangeName(t, 'Maia'))),
    fixed('lakeRiver', 'FEATURE_RIVER', 'Rivers', (t) => (t.texts = withText(t.texts, 'Civilopedia', 'Water that flows to the sea.'))),
    // A slot's words and picture, a kind's heading and symbol, a level's look with the bar of
    // the side it leaves empty (an error, so its words are scanned).
    fixed('greatWorkSlot', 'GREAT_WORK_SLOT_MUSIC', 'Stages', (t) => {
      t.columns = { EmptyIcon: 'GreatWorks_Book_Empty.dds' };
      t.texts = { SlotsToolTipText: 'Stages: [number]', EmptyToolTipText: 'A silent stage' };
    }),
    fixed('cityStateKind', 'MINOR_TRAIT_MARITIME', 'Seafarers', (t) => {
      t.columns = { TraitIcon: 'CityStateCultured.dds' };
      t.texts = withChangeName(t, 'Seafaring City-States');
    }),
    fixed('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_ALLIES', 'Allied', (t) => (t.columns = { StatusIcon: 'CityStateMeterGreen32.dds', StatusMeterIconAtlasIndex: 1, NegativeStatusMeter: 'CityStateMeterBaseRed.dds' })),
  ];
  // A leaning with every box and both lists, and a change to each of the computer players' areas
  // with its lists filled and a value each check warns about (the strategy notes, the army's places, the plans' words).
  const leaning = of('aiLeaning');
  leaning.ext = { who: 'cityStates' };
  leaning.columns = { ...leaning.columns, TechPrereq: 'TECH_WRITING', TechObsolete: 'TECH_WRITING', Advisor: 'SCIENCE' };
  leaning.lists = { AIEconomicStrategy_Player_Flavors: { added: [{ FlavorType: 'FLAVOR_WONDER', Flavor: 6 }] }, AIEconomicStrategy_City_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: -3 }] } };
  let aiChangeCount = 1;
  const ai = (area: TweakTarget, row: string, fill: (t: TweakComponent) => void) => {
    const t = newTweak(`Computer players, change ${aiChangeCount++}`);
    t.area = area;
    t.row = { existing: row };
    fill(t);
    return t;
  };
  const aiChanges = [
    ai('economicStrategy', 'ECONOMICAISTRATEGY_NEED_HAPPINESS', (t) => {
      t.columns = { WeightThreshold: 0, CheckTriggerTurnCount: 0, TechObsolete: 'TECH_RADAR', Advisor: 'ECONOMIC' };
      t.texts = { AdvisorCounsel: 'Our people grumble.' };
      t.lists = { AIEconomicStrategy_PersonalityFlavorThresholdMods: { added: [{ FlavorType: 'FLAVOR_HAPPINESS', Flavor: 2 }] }, AIEconomicStrategy_Player_Flavors: { added: [{ FlavorType: 'FLAVOR_HAPPINESS', Flavor: 30 }] } };
    }),
    ai('militaryStrategy', 'MILITARYAISTRATEGY_AT_WAR', (t) => {
      t.columns = { WeightThreshold: 4, OnlyMinorCivs: 1 };
      t.lists = { AIMilitaryStrategy_PersonalityFlavorThresholdMods: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 1 }] }, AIMilitaryStrategy_City_Flavors: { removed: [{ FlavorType: 'FLAVOR_WONDER' }] } };
    }),
    ai('cityStrategy', 'AICITYSTRATEGY_LANDLOCKED', (t) => {
      t.columns = { TechObsolete: 'TECH_OPTICS' };
      t.lists = { AICityStrategy_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: -20 }] } };
    }),
    ai('grandStrategy', 'AIGRANDSTRATEGY_UNITED_NATIONS', (t) => {
      t.lists = { AIGrandStrategy_Flavors: { removed: [{ FlavorType: 'FLAVOR_DIPLOMACY' }] }, AIGrandStrategy_Yields: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 50 }, { YieldType: 'YIELD_CULTURE', Yield: 5 }] } };
    }),
    ai('citySpecialization', 'CITYSPECIALIZATION_COMMERCE', (t) => {
      t.columns = { MustBeCoastal: 1 };
      t.lists = { CitySpecialization_TargetYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 180 }] } };
    }),
    ai('tacticalMove', 'TACTICAL_POSTURE_COUNTERATTACK', (t) => {
      t.columns = { Priority: 12 };
    }),
    ai('formation', 'MUFORMATION_NUKE_ATTACK', (t) => {
      t.lists = { MultiUnitFormation_SlotEntries: { added: [{ Place: 9, PrimaryUnitType: 'UNITAI_TREASURE', SecondaryUnitType: 'UNITAI_TRADE_UNIT', MultiUnitPositionType: 'MUPOSITION_BOMBARD', RequiredSlot: 1 }] } };
    }),
    ai('specialUnit', 'SPECIALUNIT_STEALTH', (t) => {
      t.columns = { Valid: 0 };
      t.lists = { SpecialUnit_ProductionTraits: { added: [{ TraitType: 'TRAIT_FIGHT_WELL_DAMAGED', Trait: 20 }] } };
    }),
  ];
  project.properties = { ...project.properties, packages: { ...project.properties.packages, godsAndKings: 'dontRequire', braveNewWorld: 'dontRequire' } };
  project.components.push(rules, bTweak, pTweak, other, pageTweak, road, research, huntTweak, paid, prince, mounted, hoard, fuji, ...fixedLists, ...aiChanges);
  // Maps and media: civilization music, a model's sounds and a map script whose
  // declaration has problems, so their words in the preview are checked too.
  const files: NonNullable<ModProject['pack']>['files'] = [
    { purpose: 'track', name: 'Calm.ogg', target: civ.id, sourceAssetId: 'pack-calm' },
    { purpose: 'support', name: 'fx_wolf.ftsxml', target: '', sourceAssetId: 'pack-trig', sounds: ['AS3D_UNIT_WORDS_WOLF_BITE', 'AS3D_UNIT_WORDS_WOLF_HOWL'] },
    { purpose: 'unitSound', name: 'Bite.wav', target: '', tag: 'AS3D_UNIT_WORDS_WOLF_BITE', sourceAssetId: 'pack-bite' },
    { purpose: 'map', name: 'Wild_Words.lua', target: '', sourceAssetId: 'pack-map', map: { name: 'Wild', description: '', folder: '', size: '', picture: 0 },
      mapInfo: readMapScriptInfo('function GetMapScriptInfo() return { Name = "Wild", Bogus = 1, CustomOptions = { { Values = { "A" }, DefaultValue = 4 } } } end') },
  ];
  project.pack = { files };
  for (const f of files) project.assets.push({ id: f.sourceAssetId, fileName: f.sourceAssetId + '.pack', originalName: f.name, width: 0, height: 0 });
  return project;
}

const EXAMPLES = readdirSync(join(ROOT, 'examples'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

describe('beginner words: no technical word outside "Technical details"', () => {
  it('the guard catches what it should (a raw Type, a table, a file path, SQL)', () => {
    const el = document.createElement('div');
    el.innerHTML =
      '<ul><li>Based on UNIT_SWORDSMAN.</li><li>Rows (Building_FreeUnits).</li><li>File SQL/Unit_X.sql.</li><li>Made with SQL.</li><li>Fine, Lua.log is read.</li></ul>' +
      '<details><summary>Technical details</summary><ul><li>UNIT_SWORDSMAN in SQL/Unit_X.sql</li></ul></details>';
    const found = offences(el);
    expect(found.some((f) => f.startsWith('a raw Type (UNIT_SWORDSMAN)'))).toBe(true);
    expect(found.some((f) => f.startsWith('a table name (Building_FreeUnits)'))).toBe(true);
    expect(found.some((f) => f.startsWith('a generated file path'))).toBe(true);
    expect(found.some((f) => f.startsWith('SQL'))).toBe(true);
    expect(found.some((f) => f.includes('Lua.log'))).toBe(false);
    // The fold's own lines are allowed.
    expect(found.filter((f) => f.includes('in SQL/Unit_X.sql'))).toEqual([]);
  });

  it.each(EXAMPLES)('example %s', async (name) => {
    const project = loadProject(JSON.parse(readFileSync(join(ROOT, 'examples', name, 'project.5cam.json'), 'utf8')));
    expect(await check(project, name)).toEqual([]);
  }, 300_000);

  it('Health folds how the mod is written, the description file included, under "Technical details"', async () => {
    const c = await mountApp(loadProject(JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/examples/atlantis/project.5cam.json'), 'utf8'))));
    await waitForFrame();
    await click(Array.from(c.querySelectorAll('#preview [role=tab]')).find((t) => t.textContent?.startsWith('Health')) as HTMLElement);
    await waitForFrame();
    // The game tests' own folds (each test's technical words, the tests every mod shares) are checked in tests/game-tests.test.ts.
    const folds = Array.from(c.querySelectorAll('#preview [role=tabpanel] details')).filter((f) => !f.closest('[aria-labelledby=game-tests-head]'));
    expect(folds.map((f) => f.querySelector(':scope > summary')!.textContent)).toEqual(['Technical details']);
    expect(folds[0]!.textContent).toMatch(/The mod’s description file: 1 entry(?![a-z])/);
    await unmountAll();
  });

  it('a project with every kind, from defaults', async () => {
    expect(await check(everyKind(), 'every kind')).toEqual([]);
  }, 300_000);

  it('a project with every kind, most boxes filled in', async () => {
    expect(await check(everyKindFilled(), 'every kind, filled')).toEqual([]);
  }, 300_000);

  // Another mod's settings have no words of 5CAM's own; they are that mod's names made readable (data read
  // from the mod, tests/fixtures/other-mod), so the same guard holds with no allow-list.
  it('a project built on another mod, setting its columns and its list', async () => {
    const read = await learnModAt(join(ROOT, 'tests/fixtures/other-mod/Fixture Speeds (v 3)/Fixture Speeds.modinfo'));
    const project = newProject('Saga', 'Words');
    project.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: read.id!, title: read.name, minVersion: 3, learned: read.learned }];
    const speed: TweakComponent = {
      ...newTweak('Standard speed changes'), area: 'gameSpeed', row: { existing: 'GAMESPEED_STANDARD' },
      columns: { FixtureTradeDuration: 45, FixtureSeasonal: 1 },
      lists: { GameSpeed_FixtureEvents: { added: [{ EventName: 'Saga winter', Turns: 20 }] } },
    };
    const civ = (COMPONENT_DEFS.civilization.create as (n?: string) => ModComponent)('Vinland');
    (civ as ComponentOfKind<'civilization'>).ext.ability.columns = { FixtureBonusName: 'UNIT_WARRIOR' };
    project.components.push(speed, civ);
    expect(await check(project, 'another mod')).toEqual([]);
  }, 300_000);
});

/**
 * The editors, with "Show game names" off (its default): no hint, note, label
 * or button says how the mod is written (XML, SQL) or names the game-rules
 * table ("defines"), such as "Safe XML/SQL" on a building's
 * per-specialist yields.
 */
const FILE_WORDS = /\b(?:XML|SQL)\b|\bdefines\b/i;
/**
 * Words of planning, which a beginner must not meet, a path of the app's files; and the game's sound and city-size names (AS2D_…, ASSS_…, CITYSIZE_…), which
 * are shown in words.
 */
const INTERNAL_WORDS = /\bphase \d|\bto be decided\b|\bS\d\b|\baudit\b|\bdecision [A-Z]?\d|\bdocs\/|\bsrc\/|\.(?:md|cpp)\b|\b(?:AS2D|ASSS|CITYSIZE)_[A-Z0-9_]+|\bCv\w+::/;

/**
 * A raw game name in an editor's field (as "CONCEPT_ALPHA_PAGE" for a related
 * page written both ways): any Type-like code in a box, its words or its list's rows, outside a "(Modders: …)" aside,
 * which names the code on purpose. A problem notice's line too, when it names a game item in a code the user did not type
 * (a package warning's "(BELIEF_GODDESS_HUNT)"): what the user typed is quoted (“…” or "…") and allowed.
 */
const RAW_TYPE = /\b[A-Z][A-Z0-9]{2,}_[A-Z0-9_]{2,}\b/;

function fileWordLines(root: Element): string[] {
  const out = new Set<string>();
  for (const el of Array.from(root.querySelectorAll('.rj-note, .rj-hint, .rj-desc, .rj-name, button, summary, legend, label, h1, h2, h3, p, li'))) {
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    const words = text.replace(/\(Modders: [^)]*\)/g, '').replace(/TXT_KEY_…/g, '');
    const inField = !!el.closest('[data-field], [data-fields], .rj-field');
    const problem = el.closest('.fc-problems') ? words.replace(/“[^”]*”|"[^"]*"/g, '') : '';
    if (FILE_WORDS.test(text) || INTERNAL_WORDS.test(text) || (inField && RAW_TYPE.test(words)) || RAW_TYPE.test(problem)) out.add(text.slice(0, 160));
  }
  return [...out];
}

describe('beginner words: no XML, SQL, "defines", planning words or sound names in the editors while game names are off', () => {

  it('the guard catches planning words and sound names', () => {
    const el = document.createElement('div');
    el.innerHTML =
      `<p class="rj-note">Its sounds and music: the flutes of phase ${17} are to be decided.</p><li>Track: AS2D_ANFORTAS_WOUND</li><li>City size: CITYSIZE_SMALL</li><p>Kept as it is.</p><p class="rj-note">It is read (CvGame::testVictory).</p>`;
    expect(fileWordLines(el)).toHaveLength(4);
    const raw = document.createElement('div');
    raw.innerHTML = '<div data-field="X"><p class="rj-note">Also here, set by “Alpha”: CONCEPT_ALPHA_PAGE.</p><p class="rj-note">Kept (Modders: UNIT_WARRIOR).</p></div>';
    expect(fileWordLines(raw)).toHaveLength(1);
    const notice = document.createElement('div');
    notice.innerHTML = '<ul class="fc-problems"><li>"Hearth Faith": its base belief (BELIEF_GODDESS_HUNT) ships with Gods &amp; Kings.</li><li>"Old": "X" names “UNIT_TYPED_BY_HAND”, which is not one the game has.</li></ul>';
    expect(fileWordLines(notice)).toHaveLength(1);
  });

  it('every editor of a project with every kind, every tab and fold open', async () => {
    const project = everyKindFilled();
    const c = await mountApp(project);
    await waitForFrame();
    const found = new Set<string>();
    for (const comp of project.components) {
      const row = Array.from(c.querySelectorAll<HTMLElement>('.fc-side .rj-browse-list button')).find((b) => b.textContent?.trim().startsWith(comp.name));
      if (!row) throw new Error(`no side-list row for ${comp.name}`);
      await click(row);
      await waitForFrame();
      const tabs = Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
      for (const t of tabs.length ? tabs : [null]) {
        if (t) await click(t);
        for (let k = 0; k < 4; k++) {
          const closed = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details:not([open])'));
          if (!closed.length) break;
          await act(async () => {
            for (const d of closed) {
              d.open = true;
              d.dispatchEvent(new Event('toggle'));
            }
          });
        }
        for (const l of fileWordLines(c.querySelector('.editor')!)) found.add(`${kindOf(comp)} "${comp.name}"${t ? ` › ${t.textContent}` : ''}: ${l}`);
      }
    }
    expect([...found]).toEqual([]);
  }, 120_000);
});

/**
 * The places of the side list: the side list itself, the chooser and its
 * searches, Game rules and Look up the game (its start page and an item's page, settings open) show no raw Type, no
 * game table name and no file word while "Show game names" is off. A rule's "(Modders: NAME)" note is for modders
 * and allowed, as in the editors, and so are the examples in the "Show game names" switch's own description.
 */
describe('beginner words: the side list and its places', () => {
  // The "Show game names" switch names examples of game names on purpose: it says what turning it on adds.
  const lines = (root: Element) => Array.from(root.querySelectorAll('button, summary, label, h1, h2, h3, p, li, dt, dd, .rj-badge'))
    .filter((e) => !e.closest('.rj-settings'))
    .map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').replace(/\(Modders: [^)]*\)/g, '').trim()).filter(Boolean);
  // A list with no words of its own would show its game name spelt out ("Unit gameplay 2 D scripts").
  // ("Map sizes" is also what players call them: a list with words of its own has that name.)
  const worded = new Set(tables.filter(hasTableWords).map(tableName));
  const spelt = tables.filter((t) => !hasTableWords(t)).map((t) => humanizeColumn(t)).filter((w) => w.includes(' ') && !worded.has(w));
  const offending = (root: Element, where: string) => {
    const out = new Set<string>();
    for (const line of lines(root)) {
      for (const b of BANNED) {
        const hit = b.test(line);
        if (hit) out.add(`${where}: ${b.why} (${hit}): ${line.slice(0, 120)}`);
      }
      const name = spelt.find((w) => line.includes(w));
      if (name) out.add(`${where}: a game name spelt out (${name}): ${line.slice(0, 120)}`);
    }
    return [...out];
  };
  const type = (input: HTMLInputElement, text: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  it('the side list, the chooser with its searches, Game rules and Look up the game', async () => {
    const project = loadProject(JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/examples/atlantis/project.5cam.json'), 'utf8')));
    const c = await mountApp(project);
    await waitForFrame();
    const side = c.querySelector('#side')!;
    const main = c.querySelector('#main')!;
    const press = (scope: Element, words: RegExp) => click(Array.from(scope.querySelectorAll('button')).find((b) => words.test(b.textContent ?? ''))!);
    const found = [...offending(side, 'side list')];
    await press(side, /^Add to your mod$/);
    for (const summary of Array.from(main.querySelectorAll<HTMLElement>('details > summary'))) await click(summary);
    found.push(...offending(main, 'chooser'));
    for (const query of ['swordsman', 'golden age', 'gold']) {
      await type(main.querySelector<HTMLInputElement>('.fc-add-search input')!, query);
      found.push(...offending(main, `chooser, "${query}"`));
    }
    await press(side, /^Game rules/);
    found.push(...offending(main, 'Game rules'));
    await act(async () => {
      Array.from(side.querySelectorAll('button')).find((b) => /^Look up the game/.test(b.textContent ?? ''))!.click();
      await import('../src/renderer/src/GameTables');
    });
    for (const summary of Array.from(main.querySelectorAll<HTMLElement>('details > summary'))) await click(summary);
    found.push(...offending(main, 'Look up the game'));
    await press(main, /^All lists/);
    found.push(...offending(main, 'Look up the game › All lists'));
    await type(main.querySelector<HTMLInputElement>('.gt-tools input')!, 'swordsman');
    await click(main.querySelector('.gt-rows .rj-browse-row')!);
    expect(main.querySelector('#look-up-details')!.textContent).toBe('Swordsman');
    for (const summary of Array.from(main.querySelectorAll<HTMLElement>('details > summary'))) await click(summary);
    found.push(...offending(main, 'Look up the game › Swordsman'));
    expect(found).toEqual([]);
  }, 300_000);
});
