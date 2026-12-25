/**
 * Game rules written once, over an item's {@link ItemView}:
 * each is a property of a game row and its lists, so it holds for a new item
 * and for a change to one of the game's rows alike.
 *
 * Scope: a rule judges the row as it ends (a change sees every change of this
 * mod to the row, so an earlier one is not judged on a state a later one
 * mends). It reports on a change only when that change sets something the rule
 * reads, and on a new item always. A problem the item starts with is not its
 * own: one a change's game row had before any of this mod's changes, and one a
 * new item's base has unless the item sets one of the rule's settings itself
 * (a copy of the Great Firewall keeps its Scientist kind with no slots, as the
 * Great Firewall does).
 * A rule that holds in one mode only stays with its kind and says why in {@link ONE_MODE_RULES}.
 *
 * Messages name the box through the view (`fieldOf`, `fieldOfList`): a typed
 * field on a new item of a hand-typed kind, the column or list elsewhere.
 */

import { messageHead, quotedName, possessive, andList } from '../format';
import type { ModComponent, TweakTarget, ValidationIssue } from '../types';
import { buildingClassOfType, itemView, oncePerPass, typeNameOf, viewOfType, type ItemView, type ItemViewContext, type ViewIndex } from '../itemView';
import { BASE_MAIN, BASE_CHILD } from '../schema/baseRows.generated';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../schema/tableFields/promotions';
import { BELIEF_KIND_COLUMNS } from '../schema/tableFields/beliefs';
import { branchLabel, isIdeology, policyLabel } from '../schema/policyTree';
import { policyOnSameSquare } from '../policySquares';
import { GREAT_WORK_SLOT_TYPES, SPECIALIST_TYPES } from '../schema/civ5data';
import { isGameSound2d } from '../schema/gameSounds2d';
import { DB_BUILDING_CLASSES, DB_BUILDS, DB_IMPROVEMENTS, DB_OTHER_UNIT_ART, DB_UNIT_ART_TAGS } from '../schema/civ5db.generated';
import { childTableSpec, sameChildKey } from '../schema/childTables';
import { civilizationsWithRules } from '../gameplay';
import { grantPromotions } from '../unitGrant';
import { componentTypeName } from '../ids';
import { columnLabel } from '../schema/tableFields';
import { columnKind } from '../schema/catalog';
import { gameLinesOf, isGameResponse, SILENT_WHEN_EMPTY, situation } from '../schema/diplomacy';
import { DEFINE_BY_NAME, tweakOwnTabLabel, tweakTargetInfo } from '../schema/tweaks';
import { ruleTitleByName } from '../schema/ruleTopics';
import { greatWorkFacts, greatWorkKind, OVERVIEW_LISTED_TYPES, OVERVIEW_SLOTS_BY_CLASS, OVERVIEW_SLOTS_BY_TYPE } from '../schema/greatWorks';
import { BUILDING_BY_TYPE } from '../schema/catalog';
import { STAND_IN_SPY_NAME } from '../schema/civilizationLists';
import { isYes as on } from '../yes';
import { religionUsed } from '../schema/religions';
import { VICTORY_CONGRESS_RULES } from './victoryCongressRules';
import { NUMBER_RULES } from './numberRules';
import { NEEDS_RULES } from './needsRules';
import { ROUNDED_AWAY_RULES } from './roundedAwayRules';
import { isNew, isTweak, kindOf } from '../types';
import { RUIN_AND_WONDER_RULES } from './ruinAndWonderRules';
import { COMPUTER_PLAYER_RULES } from './computerPlayerRules';
import { OTHER_SETTINGS_RULES } from './otherSettingsRules';
import { RESOURCE_RULES } from './resourceRules';
import { FREE_ONLY_AND_UPGRADE_RULES } from './freeOnlyAndUpgradeRules';
import { LEADER_RANGE_RULES } from './leaderRangeRules';
import { CLASS_OWNER_RULES } from './classOwners';
import { SETTINGS_RULES } from './settingsRules';
import { SETTINGS_RULES_ABILITIES } from './settingsRulesAbilities';
import { gameTableOf } from '../schema/listTables';
import { scriptEffectProblems } from '../gameplay';
import { addedRowPlace } from './childRows';
import { calendarRangeProblem, startYearOf, stepsOf } from '../schema/gameSpeedCalendar';
import { numOrBlank as num, set } from '../cells';

export interface RuleIssue {
  severity: 'error' | 'warning';
  message: string;
  field: string;
  /** A problem about one row a list adds: its place among them (validate/childRows.ts `drawnRowPlace`), for "Go to". */
  row?: number | undefined;
  /** Something not filled in yet, not something wrong (ValidationIssue `todo`). */
  todo?: true;
}

export interface ItemRule {
  id: string;
  /** The areas it is about: a new item's kind, or a change's area (they share names: 'unit', 'policy', …). */
  areas: readonly string[];
  /** Columns of the item's own row it reads. */
  columns?: readonly string[];
  /** Lists it reads. */
  lists?: readonly string[];
  /** Parts of the item's own (`ext`, areas.ts EXT_FIELDS) it reads: a change is judged when it holds one. */
  ext?: readonly string[];
  /** Its own words it reads (text columns, `texts`): a change is judged when it gives one new words. */
  texts?: readonly string[];
  /**
   * For a rule about a choice the item makes (a specialist kind and its slots): the columns of that
   * choice. A new item that sets none of them is not told: Great Person points set to 0 alone (the
   * world wonder start, a Stonehenge copy) do not make the Engineer kind it keeps its own doing.
   */
  triggers?: readonly string[];
  /**
   * Set (with why) when the verdict depends on the item's own Type (what gives it, whether it needs
   * itself): its base's verdict is about another Type, so the start-state filter does not apply.
   */
  byOwnType?: string;
  check: (view: ItemView) => RuleIssue[];
}


/** Whether the item starts from a row known here: a game row (with data), its own base of this mod, or none at all (written fresh). */
function startsKnown(view: ItemView): boolean {
  if (!view.table || !view.sourceType) return view.mode === 'new' && !view.sourceType;
  if (BASE_MAIN[view.table]?.rows[view.sourceType]) return true;
  return view.mode === 'new' && (() => { const b = view.context.index?.own.get(view.table)?.get(view.sourceType); return !!b && kindOf(b) === view.area; })();
}

/** A column of a game row that gives a promotion (a building's free promotion, a feature's to units passing it): not a prerequisite. */
export const givesPromotion = (table: string, column: string) => /FreePromotion/.test(column) || (table !== 'UnitPromotions' && columnKind(table, column) === 'ref:UnitPromotions');

/**
 * The items of this pass that give each promotion, by Type: only what gives one
 * (a unit's free promotions, a change's add-on, a building's free promotion,
 * the rows a list of free promotions adds: a policy's, a technology's, an
 * ability's, another promotion's after combat), never a mention (a base, a
 * prerequisite, a removed row). Worked out once per pass.
 */
const giversCache = new WeakMap<ViewIndex, Map<string, Set<ModComponent>>>();
function giversByPass(view: ItemView): Map<string, Set<ModComponent>> {
  const ix = view.context.index!;
  let givers = giversCache.get(ix);
  if (givers) return givers;
  const found = new Map<string, Set<ModComponent>>();
  const add = (type: unknown, c: ModComponent) => {
    if (typeof type === 'string' && type) (found.get(type) ?? found.set(type, new Set()).get(type)!).add(c);
  };
  for (const c of view.project?.components ?? []) {
    const v = itemView(c, view.context);
    if (v.table) for (const col of v.columnsSet()) if (givesPromotion(v.table, col)) add(v.get(col), c);
    for (const table of Object.keys(c.lists ?? {})) {
      const spec = childTableSpec(table);
      const cols = spec?.columns.filter((col) => col.refTable === 'UnitPromotions').map((col) => col.column) ?? [];
      for (const row of v.ownEdit(table)?.added ?? []) for (const col of cols) add(row[col], c);
    }
  }
  // What an effect during play gives (generate/unitGrant.ts, and a promotion held on team land).
  const project = view.project;
  if (project) {
    const granted = new Map(grantPromotions(project).map((p) => [p.value, p.type]));
    for (const c of civilizationsWithRules(project)) {
      for (const rule of c.ext.gameplayRules ?? []) {
        if (rule.kind === 'unitGrant') add(granted.get(rule.promotionId), c);
        if (rule.kind === 'territory') add(granted.get(`project:${rule.target}`), c);
      }
    }
  }
  giversCache.set(ix, found);
  return (givers = found);
}

/** Whether anything gives the promotion `type`: this mod (other than `self`), or the game. */
function promotionGiven(view: ItemView, type: string): boolean {
  return promotionGivers(view, type).length > 0 || namedByGame(type);
}
/** What of this mod gives the promotion `type`, other than `self`. */
export const promotionGivers = (view: ItemView, type: string): ModComponent[] => [...(giversByPass(view).get(type) ?? [])].filter((other) => other.id !== view.component?.id);

/** The rows an item adds to a list itself (not kept from what it starts from). */
function ownRows(view: ItemView, table: string) {
  const spec = childTableSpec(table);
  const kept = view.keptRows(table);
  return view.rows(table).filter((r) => !spec || !kept.some((k) => sameChildKey(spec, k, r)));
}

/**
 * Promotions the game's engine gives by name (PostDefines, Table = UnitPromotions:
 * embarking, the ocean limits, a Missionary's welcome …), not through any table
 * here. tests/item-rules.test.ts checks the list against docs/reference/civ5db/PostDefines.csv.
 */
export const ENGINE_PROMOTIONS: readonly string[] = [
  'PROMOTION_EMBARKATION',
  'PROMOTION_DEFENSIVE_EMBARKATION',
  'PROMOTION_ALLWATER_EMBARKATION',
  'PROMOTION_OCEAN_IMPASSABLE',
  'PROMOTION_OCEAN_IMPASSABLE_UNTIL_ASTRONOMY',
  'PROMOTION_ONLY_DEFENSIVE',
  'PROMOTION_UNWELCOME_EVANGELIST',
  'PROMOTION_GOODY_HUT_PICKER',
];

/**
 * Every Type the game gives as a promotion: named anywhere in its data outside
 * the promotions' own tables (a unit's, policy's, building's … free
 * promotion), given after combat by another promotion
 * (UnitPromotions_PostCombatRandomPromotion.NewPromotion), or by the engine.
 */
let gameNamed: Set<string> | undefined;
function namedByGame(type: string): boolean {
  if (!gameNamed) {
    gameNamed = new Set(ENGINE_PROMOTIONS);
    for (const [table, t] of Object.entries(BASE_MAIN)) {
      if (table === 'UnitPromotions') continue;
      for (const row of Object.values(t.rows)) for (const v of Object.values(row)) if (typeof v === 'string') gameNamed.add(v);
    }
    for (const [table, t] of Object.entries(BASE_CHILD)) {
      const at = table === 'UnitPromotions_PostCombatRandomPromotion' ? t.columns.indexOf('NewPromotion') : -1;
      // A promotion's own lists, under any name (a unit type's promotions are UnitPromotions_UnitCombats: listTables.ts).
      if (gameTableOf(table).startsWith('UnitPromotions') && at < 0) continue;
      for (const rows of Object.values(t.rows)) for (const cells of rows) cells.forEach((v, i) => typeof v === 'string' && (at < 0 || i === at) && gameNamed!.add(v));
    }
  }
  return gameNamed.has(type);
}

/**
 * Whether a resource's list names the improvement `type` (Improvement_ResourceTypes is the resources' list,
 * keyed by the resource): the game's resources as this mod's changes leave them, and this mod's own.
 */
function resourcesName(view: ItemView, type: string | undefined): boolean {
  if (!type) return false;
  const ctx = view.context;
  const resources = new Set([...Object.keys(BASE_CHILD.Improvement_ResourceTypes?.rows ?? {}), ...Object.keys(BASE_MAIN.Resources?.rows ?? {})]);
  for (const c of view.project?.components ?? []) if (isNew(c, 'resource')) resources.add(componentTypeName('resource', c, view.prefix));
  return [...resources].some((r) => (viewOfType('Resources', r, ctx)?.rows('Improvement_ResourceTypes') ?? []).some((row) => row.ImprovementType === type));
}

/** A building class in words: the game's name for it, or this mod's building that has it. */
function classWords(cls: string, own: ReadonlyMap<string, ModComponent>): string {
  return own.get(cls)?.name.trim() || DB_BUILDING_CLASSES.find((b) => b.type === cls)?.label || cls;
}

/** This mod's buildings with a class of their own, by that class. */
const byClassOf = oncePerPass((view): ReadonlyMap<string, ModComponent> => {
  const out = new Map<string, ModComponent>();
  for (const c of view.project?.components ?? []) if (isNew(c, 'building') && c.ext.availability.mode !== 'unique') out.set(componentTypeName('buildingClass', c, view.prefix), c);
  return out;
});

/** Every unit model name the game has. */
const GAME_UNIT_ART = new Set([...DB_UNIT_ART_TAGS.map((t) => t.type), ...DB_OTHER_UNIT_ART]);

export const ITEM_RULES: ItemRule[] = [
  {
    // A civilization's effects during play that run as a script (core/gameplay.ts): each input checked from its data,
    // and what the effects share across the project (a bonus used twice, a rule id twice).
    id: 'civilization.effectsDuringPlay',
    areas: ['civilization'],
    ext: ['gameplayRules'],
    byOwnType: 'its effects are its own: no base and no game row has any',
    check: (view) => (view.project && view.component ? scriptEffectProblems(view.project, view.component, view.context) : []),
  },
  {
    // A discovery speech by a sound's name (Technologies.AudioIntro, AudioIntroHeader): the game plays nothing for a name it does not have.
    id: 'technology.speechSound',
    areas: ['technology'],
    columns: ['AudioIntro', 'AudioIntroHeader'],
    check: (view) => ['AudioIntro', 'AudioIntroHeader'].flatMap((column) => {
      const name = view.columnsSet().includes(column) ? view.get(column) : undefined;
      if (typeof name !== 'string' || !name || isGameSound2d(name) || view.context.project?.pack?.files.some((f) => f.tag === name)) return [];
      return [{ severity: 'warning' as const, field: view.fieldOf(column), message: `“${columnLabel('Technologies', column)}” is the sound “${name}”, which neither the game nor this mod has, so nothing is played. Choose a technology whose speech it should have. (Fine if another mod this one needs brings that sound.)` }];
    }),
  },
  {
    // The game draws no model for an art name it does not have. This mod's names are the ones made for its units (a model
    // under Maps and media, an icon in its own art definition), which end with the unit's own game name.
    id: 'unit.modelKnown',
    areas: ['unit'],
    columns: ['UnitArtInfo'],
    check: (view) => {
      const name = view.get('UnitArtInfo');
      if (!set(name) || GAME_UNIT_ART.has(name)) return [];
      const own = (view.project?.components ?? []).some((c) => isNew(c, 'unit') && name.endsWith(`_${componentTypeName('unit', c, view.prefix)}`));
      return own ? [] : [{ severity: 'warning', field: view.fieldOf('UnitArtInfo'), message: `“${columnLabel('Units', 'UnitArtInfo')}” is “${name}”, which neither the game nor this mod has, so the unit would have no model on the map. Choose a game unit it should look like. (Fine if another mod this one needs brings that model.)` }];
    },
  },
  {
    id: 'building.enhancedYieldsNeedTech',
    areas: ['building'],
    columns: ['EnhancedYieldTech'],
    lists: ['Building_TechEnhancedYieldChanges'],
    check: (view) =>
      view.rows('Building_TechEnhancedYieldChanges').length > 0 && !set(view.get('EnhancedYieldTech'))
        ? [{ severity: 'error', field: view.fieldOf('EnhancedYieldTech'), message: `it has extra yields that wait for a technology, but no technology is chosen, so they would never start. Choose one under “${columnLabel('Buildings', 'EnhancedYieldTech')}”.` }]
        : [],
  },
  {
    // A building's needed buildings are classes (Building_ClassesNeededInCity), in both modes since format 8: one of its
    // own class can never be had first, and neither can a chain of this mod's buildings that leads back to it.
    id: 'building.neededBuildingsReachable',
    areas: ['building'],
    lists: ['Building_ClassesNeededInCity'],
    byOwnType: 'needing itself first is asked of its own class: a base never needs the copy',
    check: (view) => {
      const table = 'Building_ClassesNeededInCity';
      const ownClass = view.ownType ? buildingClassOfType(view.ownType, view.context) : undefined;
      if (!ownClass) return [];
      const field = view.fieldOfList(table);
      const needs = (v: ItemView) => v.rows(table).map((r) => String(r.BuildingClassType ?? '')).filter(Boolean);
      const out: RuleIssue[] = [];
      // A new building with a class of its own, needing that class: itself.
      const itself = view.mode === 'new' && !!view.component && isNew(view.component, 'building') && view.component.ext.availability.mode !== 'unique';
      for (const c of needs(view)) {
        if (c !== ownClass) continue;
        out.push({
          severity: 'error',
          field,
          message: itself
            ? 'it requires itself in the city, so it could never be built. Remove it from its own requirements.'
            : `it requires a building of its own kind (${classWords(c, byClassOf(view))}) in the city: it would need itself first, so it could never be built. Remove that requirement.`,
        });
      }
      // This mod's buildings with a class of their own, by that class: the chain is followed through them only (the game's need no checking).
      const byClass = byClassOf(view);
      const seen = new Set<string>([ownClass]);
      const walk = (classes: string[], path: string[]): string[] | undefined => {
        for (const c of classes) {
          if (c === ownClass) return path.length > 0 ? path : undefined;
          const next = byClass.get(c);
          if (!next || seen.has(c)) continue;
          seen.add(c);
          const name = next.name.trim() || c;
          const found = walk(needs(itemView(next, view.context)), [...path, name]);
          if (found) return found;
        }
        return undefined;
      };
      const loop = walk(needs(view).filter((c) => c !== ownClass), []);
      if (loop) {
        const name = view.component?.name.trim() || view.ownType || 'it';
        out.push({ severity: 'error', field, message: `its required buildings loop back to it (${[name, ...loop, name].join(' needs ')}), so none of them could ever be built. Break the loop.` });
      }
      return out;
    },
  },
  {
    id: 'building.specialistsNeedSlots',
    areas: ['building'],
    columns: ['SpecialistType', 'SpecialistCount', 'GreatPeopleRateChange'],
    triggers: ['SpecialistType', 'SpecialistCount'],
    check: (view) => {
      const kind = view.get('SpecialistType');
      if (!set(kind) || !SPECIALIST_TYPES.some((s) => s.type === kind)) return [];
      // A kind with 0 slots is the game's way to give Great Person points only (the Pyramids), so points answer it.
      if (num(view.get('SpecialistCount')) !== 0 || (num(view.get('GreatPeopleRateChange')) ?? 0) > 0) return [];
      const label = SPECIALIST_TYPES.find((s) => s.type === kind)?.label ?? kind;
      return [
        {
          severity: 'warning',
          field: view.fieldOf('SpecialistCount'),
          message: `its specialist kind is ${label} but it has 0 slots and no Great Person points, so the kind does nothing. Set 1 or more specialist slots, or Great Person points per turn.`,
        },
      ];
    },
  },
  {
    id: 'building.greatWorksNeedSlots',
    areas: ['building'],
    columns: ['GreatWorkSlotType', 'GreatWorkCount'],
    check: (view) => {
      const kind = view.get('GreatWorkSlotType');
      if (!set(kind) || !GREAT_WORK_SLOT_TYPES.some((g) => g.type === kind) || num(view.get('GreatWorkCount')) !== 0) return [];
      const label = GREAT_WORK_SLOT_TYPES.find((g) => g.type === kind)?.label ?? kind;
      return [{ severity: 'warning', field: view.fieldOf('GreatWorkCount'), message: `it has ${label} slots chosen but the slot count comes to 0, so it can hold no Great Work. Set a slot count of 1 or more.` }];
    },
  },
  {
    // religions-great-works-routes.md Part 7: a free Great Work goes in the building's first slot
    // without a check of the slot's kind or count (CvCity.cpp 5816-5823).
    id: 'building.freeGreatWorkFits',
    areas: ['building'],
    columns: ['FreeGreatWork', 'GreatWorkSlotType', 'GreatWorkCount'],
    check: (view) => {
      const work = view.get('FreeGreatWork');
      if (!set(work)) return [];
      const facts = greatWorkFacts(view.project, work, view.prefix);
      const kind = greatWorkKind(facts?.workClass);
      if (!facts || !kind) return [];
      const count = num(view.get('GreatWorkCount')) ?? 0;
      if (view.get('GreatWorkSlotType') === kind.slot && count >= 1) return [];
      const slot = GREAT_WORK_SLOT_TYPES.find((g) => g.type === kind.slot)?.label ?? kind.slot;
      return [
        {
          severity: 'warning',
          field: view.fieldOf('FreeGreatWork'),
          message: `it gives ${quotedName(facts.name)} free when built, but it has no ${slot} slot to hold it. The game puts the work in the building’s first slot without checking its kind, so it may not show or count as it should. Not tried in a game yet. Give it ${slot} slots (1 or more), as the Parthenon has an art slot for its frieze.`,
        },
      ];
    },
  },
  {
    // religions-great-works-routes.md Part 7: the Culture Overview's fixed slot pictures.
    id: 'building.overviewSlots',
    areas: ['building'],
    columns: ['GreatWorkCount'],
    check: (view) => {
      const count = num(view.get('GreatWorkCount')) ?? 0;
      if (count <= 0) return [];
      const type = view.mode === 'existing' ? view.sourceType : view.ownType;
      const cls = view.ownType ? buildingClassOfType(view.ownType, view.context) : undefined;
      const limit = (type ? OVERVIEW_SLOTS_BY_TYPE[type] : undefined) ?? (cls ? OVERVIEW_SLOTS_BY_CLASS[cls] : undefined);
      if (limit !== undefined) {
        if (count <= limit) return [];
        return [
          {
            severity: 'error',
            field: view.fieldOf('GreatWorkCount'),
            message: `it has ${count} Great Work slots, but the Culture Overview draws ${limit} for this building (it has a fixed place for it), so its “Your Great Works” tab would stop with an error in every city. Give it ${limit === 1 ? '1 slot' : `${limit} slots or fewer`}.`,
          },
        ];
      }
      const c = view.component;
      const wonder = c && isNew(c, 'building') ? c.ext.availability.mode === 'wonder' : type ? BUILDING_BY_TYPE.get(type)?.kind === 'worldWonder' : false;
      if (wonder || (type && OVERVIEW_LISTED_TYPES.includes(type))) return [];
      return [
        {
          severity: 'warning',
          field: view.fieldOf('GreatWorkCount'),
          message: 'it has Great Work slots, but the Culture Overview, where players move works between buildings by hand, lists only world wonders and some of the game’s own buildings, so it will not be there. Works still go into it, and the city screen shows them.',
        },
      ];
    },
  },
  {
    // The game reads one preferred religion, the lowest-numbered
    // (CvCivilizationInfo::GetReligion, CvInfos.cpp 2148-2160), so a second row is ignored.
    id: 'civilization.onePreferredReligion',
    areas: ['civilization'],
    lists: ['Civilization_Religions'],
    check: (view) => {
      const types = view.rows('Civilization_Religions').map((r) => String(r.ReligionType ?? '')).filter(Boolean);
      // With no row GetReligion gives NO_RELIGION (-1), and GetReligionToFound (CvReligionClasses.cpp 616-627) looks that
      // up before trying another religion: getReligionInfo(-1) reads just before the list (CvGlobals.cpp 3418-3423). If
      // what lies there is not zero, -1 is the answer and DoFoundReligion founds nothing (CvUnit.cpp 6676-6680); if it is
      // zero, the computer takes a religion nobody prefers, as it should. The installed DLL does the same (0x101afe13).
      // Which one happens has not been seen, nor has a crash (religions-great-works-routes.md, Part 1). A human picks from
      // a list and never gets here.
      if (!types.length) return [{
        severity: 'warning',
        todo: true,
        field: view.fieldOfList('Civilization_Religions'),
        message: 'it has no Preferred religion. When a computer player has this civilization, it may then never found a religion. Choose one. Human players always choose their own.',
      }];
      if (types.length === 1) return [];
      const used = religionUsed(types, view.project, view.prefix);
      return [
        {
          severity: 'warning',
          field: view.fieldOfList('Civilization_Religions'),
          message: `it ends with ${types.length} preferred religions, but the game reads only one: ${used?.name ?? 'the first'}, the one with the lowest number (the game’s own come before this mod’s). Keep only the one you want.`,
        },
      ];
    },
  },
  {
    id: 'unit.rangedNeedsRange',
    areas: ['unit'],
    columns: ['RangedCombat', 'Range'],
    check: (view) => {
      const ranged = num(view.get('RangedCombat'));
      const range = num(view.get('Range'));
      return ranged !== undefined && ranged > 0 && range !== undefined && range <= 0
        ? [{ severity: 'warning', field: view.fieldOf('Range'), message: `it has a ranged strength of ${ranged} but a range of 0, so it can never shoot. Set Range (for example 2, as the Archer).` }]
        : [];
    },
  },
  {
    id: 'unit.freePromotionGivenAndDropped',
    areas: ['unit'],
    lists: ['Unit_FreePromotions'],
    check: (view) => {
      // What it gives: its own added rows (its list, in both modes since format 8).
      const own = view.ownEdit('Unit_FreePromotions');
      const typed = own?.added?.length ? { set: own.added, field: view.fieldOfList('Unit_FreePromotions') } : undefined;
      if (!typed) return [];
      const removed = new Set((own?.removed ?? []).map((k) => String(k.PromotionType ?? '')));
      const ends = new Set(view.rows('Unit_FreePromotions').map((r) => String(r.PromotionType ?? '')));
      // Which wins is the generator's order: the rows are written after the removals, in both modes, so it keeps it.
      return typed.set
        .map((r) => String(r.PromotionType ?? ''))
        .filter((p) => removed.has(p))
        .map((p) => ({
          severity: 'warning' as const,
          field: typed.field,
          message: ends.has(p)
            ? `it both gives and drops the free promotion ${quotedName(typeNameOf(p, view.context))}; the drop is not written, so it keeps it. Untick it under Free promotions if it should not have it.`
            : `it both gives and drops the free promotion ${quotedName(typeNameOf(p, view.context))}; it ends up without it. Tick it again under Free promotions.`,
        }));
    },
  },
  {
    id: 'resource.happinessOnlyOnLuxury',
    areas: ['resource'],
    columns: ['Happiness', 'ResourceClassType'],
    check: (view) => {
      const happiness = num(view.get('Happiness'));
      const kind = view.get('ResourceClassType');
      return happiness !== undefined && happiness !== 0 && set(kind) && kind !== 'RESOURCECLASS_LUXURY'
        ? [
            {
              severity: 'warning',
              field: view.fieldOf('Happiness'),
              message: `“Happiness it gives” is set, but it is not a luxury: no resource in the game but a luxury gives happiness. Make it a luxury under Kind of resource, or clear the happiness.`,
            },
          ]
        : [];
    },
  },
  {
    id: 'improvement.somewhereToBuild',
    areas: ['improvement'],
    columns: ['HillsMakesValid'],
    lists: ['Improvement_ValidTerrains', 'Improvement_ValidFeatures', 'Improvement_ResourceTypes'],
    // The game places an improvement by any of four (the Lumber Mill by features alone, the Pasture by its
    // resources alone, the Mine by hills): only none at all leaves it nowhere.
    check: (view) => {
      // A game improvement no build action makes (City Ruins, a Landmark) is placed by the game, not by a worker.
      if (view.mode === 'existing' && !DB_BUILDS.some((b) => b.improvement === view.ownType)) return [];
      // Its resources: a new one's own list, and the resources' lists naming it (this mod's changes and resources included).
      const resources = (view.mode === 'new' && view.rows('Improvement_ResourceTypes').length > 0) || resourcesName(view, view.ownType);
      const placed = ['Improvement_ValidTerrains', 'Improvement_ValidFeatures'].some((t) => view.rows(t).length > 0) || resources || on(view.get('HillsMakesValid'));
      return placed
        ? []
        : [
            {
              severity: 'warning',
              field: view.fieldOfList('Improvement_ValidTerrains'),
              message: `no terrains, features, resources or hills to be built on, so a worker will have nowhere to build it. Add at least one terrain, or set “Also on hills”.`,
            },
          ];
    },
  },
  {
    id: 'improvement.featureOnlyNeedsFeatures',
    areas: ['improvement'],
    columns: ['RequiresFeature'],
    lists: ['Improvement_ValidFeatures'],
    check: (view) => {
      if (!on(view.get('RequiresFeature')) || view.rows('Improvement_ValidFeatures').length > 0) return [];
      const field = view.fieldOfList('Improvement_ValidFeatures');
      if (view.mode === 'new') {
        const label = DB_IMPROVEMENTS.find((i) => i.type === view.sourceType)?.label ?? view.sourceType ?? 'improvement it is based on';
        return [
          {
            severity: 'error',
            field,
            message: `the ${label} can only be built on a terrain feature such as forest or marsh, and none is chosen, so this copy could never be built. Choose the features it is built on, or base it on an improvement built on open terrain, such as the Farm.`,
          },
        ];
      }
      return [{ severity: 'error', field, message: `it can only be built on a terrain feature such as forest or marsh, and it is built on none, so it could never be built. Choose the features it is built on.` }];
    },
  },
  {
    id: 'promotion.prerequisites',
    areas: ['promotion'],
    byOwnType: 'needing itself is asked of its own Type: a base never needs the copy',
    columns: [...PROMOTION_PREREQ_OR_COLUMNS, 'PromotionPrereq'],
    check: (view) => {
      const out: RuleIssue[] = [];
      const own = view.ownType;
      const slots = PROMOTION_PREREQ_OR_COLUMNS.map((col) => ({ col, type: view.get(col) })).filter((s): s is { col: string; type: string } => set(s.type));
      const also = view.get('PromotionPrereq');
      for (const { col, type } of [...slots, ...(set(also) ? [{ col: 'PromotionPrereq', type: also }] : [])]) {
        if (type === own) out.push({ severity: 'error', field: view.fieldOf(col), message: 'it needs itself first, so no unit can ever pick it. Choose another promotion.' });
      }
      const seen = new Set<string>();
      for (const { col, type } of slots) {
        if (seen.has(type)) out.push({ severity: 'warning', field: view.fieldOf(col), message: `${quotedName(typeNameOf(type, view.context))} is in “Needs one of these first” twice. Remove one.` });
        seen.add(type);
      }
      return out;
    },
  },
  {
    id: 'promotion.someUnitTakesIt',
    areas: ['promotion'],
    columns: ['CannotBeChosen'],
    lists: ['UnitPromotions_UnitCombats', 'UnitPromotions_CivilianUnitType'],
    byOwnType: 'whether something gives it is asked of its own Type, which no base shares (the game’s Bonus vs Helicopters promotion is given by units; a copy of it is given by nothing)',
    check: (view) => {
      if (on(view.get('CannotBeChosen'))) return [];
      if (!startsKnown(view)) return [];
      if (view.rows('UnitPromotions_UnitCombats').length + view.rows('UnitPromotions_CivilianUnitType').length > 0) return [];
      // A promotion something gives (a unit's free promotion) reaches units without being offered.
      if (view.ownType && promotionGiven(view, view.ownType)) return [];
      return [
        {
          severity: 'warning',
          field: view.fieldOfList('UnitPromotions_UnitCombats'),
          message: 'it is picked on level-up, but no kind of unit can take it, so no unit is ever offered it. Tick some under “Which units can take it”.',
        },
      ];
    },
  },
  {
    id: 'promotion.somethingGivesFreeOnly',
    areas: ['promotion'],
    columns: ['CannotBeChosen'],
    byOwnType: 'what gives it is asked of its own Type, which no base shares',
    check: (view) => {
      const own = view.ownType;
      if (!own || !on(view.get('CannotBeChosen')) || !view.project) return [];
      // Only given free: this mod or the game's own rows (a unit's, a policy's, a building's …) have to give it.
      if (promotionGiven(view, own)) return [];
      return [
        {
          severity: 'warning',
          field: view.fieldOf('CannotBeChosen'),
          message: `it is only given free, but nothing in ${view.mode === 'new' ? 'this mod' : 'the game or this mod'} gives it, so no unit will have it. Tick it under a unit’s Free promotions, or make it “Picked on level-up”.`,
        },
      ];
    },
  },
  {
    // CvUnit::initWithNameOffset (CvUnit.cpp 371-383) gives a unit its hovering promotions before it is on the map, and
    // changeExtraVisibilityRange (14579-14591) then asks for the land around it: the game stops. Seen in the game.
    id: 'promotion.hoversAndSees',
    areas: ['promotion'],
    columns: ['HoveringUnit', 'VisibilityChange'],
    byOwnType: 'which units start with it is asked of its own Type',
    check: (view) => {
      const sight = num(view.get('VisibilityChange'));
      const own = view.ownType;
      if (!own || !on(view.get('HoveringUnit')) || !sight) return [];
      const units = promotionGivers(view, own).filter((c) => c.area === 'unit');
      if (!units.length && !namedByGame(own)) return [];
      return [
        {
          severity: 'error',
          field: view.fieldOf('VisibilityChange'),
          message: `it hovers and changes sight, and ${units.length ? `${andList(units.map((c) => quotedName(c.name)))} ${units.length === 1 ? 'starts' : 'start'}` : 'units of the game start'} with it. The game crashes when such a unit appears. Clear “Sight change (tiles)” here and give the unit a second promotion for its sight, such as Extra Sight (1).`,
        },
      ];
    },
  },
  {
    id: 'policy.requirements',
    areas: ['policy'],
    byOwnType: 'requiring itself and loops are asked of its own Type: a base’s requirements never name the copy',
    columns: ['PolicyBranchType'],
    lists: ['Policy_PrereqPolicies'],
    check: (view) => {
      const out: RuleIssue[] = [];
      const own = view.ownType;
      const field = view.fieldOfList('Policy_PrereqPolicies');
      const ctx: ItemViewContext = view.context;
      const requires = (type: string): string[] => (type === own ? view : viewOfType('Policies', type, ctx))?.rows('Policy_PrereqPolicies').map((r) => String(r.PrereqPolicy ?? '')).filter(Boolean) ?? [];
      const label = (type: string) => {
        const mine = ctx.index?.own.get('Policies')?.get(type);
        return mine ? quotedName(mine.name) : policyLabel(type);
      };
      if (!own) return out;
      const required = requires(own);
      // A problem about one row this item adds lands on that row ("Go to").
      const rowOf = (pre: string) => (view.component ? addedRowPlace(view.component, 'Policy_PrereqPolicies', 'PrereqPolicy', pre) : undefined);
      if (required.includes(own)) out.push({ severity: 'error', field, row: rowOf(own), message: 'it requires itself, so no player can ever adopt it. Remove it from Requires.' });
      // The game's code asks only whether the player has each policy, of any branch (CvPolicyClasses.cpp 2919-2934); the
      // screen draws each requirement's line on the policy's own panel (SocialPolicyPopup.lua 995-1035).
      const branch = view.get('PolicyBranchType');
      if (set(branch)) {
        for (const row of ownRows(view, 'Policy_PrereqPolicies')) {
          const pre = String(row.PrereqPolicy ?? '');
          if (!pre || pre === own) continue;
          const other = viewOfType('Policies', pre, ctx);
          const theirs = other?.get('PolicyBranchType');
          if (other && (BASE_MAIN.Policies?.rows[pre] || other.mode === 'new') && theirs !== branch) {
            out.push({
              severity: 'warning',
              field,
              row: rowOf(pre),
              message: `it requires ${label(pre)}, which is in another branch (${set(theirs) ? branchLabel(theirs) : 'none'}). That works, but the policy screen draws the line between them as if both were in one branch, so its lines look wrong. Every policy of the game requires only policies of its own branch.`,
            });
          }
        }
      }
      // Loops through Requires, on the policies as this mod leaves them. Reported once, on the loop's first
      // item of this mod (a policy or a change to one), naming the stray requirement first.
      for (const pre of new Set(required)) {
        if (pre === own) continue;
        const parent: Map<string, string> = new Map([[pre, '']]);
        const queue: string[] = [pre];
        let found = false;
        while (queue.length > 0 && !found) {
          const at: string = queue.shift()!;
          for (const next of requires(at)) {
            if (parent.has(next)) continue;
            parent.set(next, at);
            if (next === own) {
              found = true;
              break;
            }
            queue.push(next);
          }
        }
        if (!found) continue;
        const path: string[] = [];
        for (let x: string | undefined = own; x; x = parent.get(x) || undefined) path.unshift(x);
        const members = new Set([own, ...path]);
        // Among the items that run this rule: a new policy, or a change that edits Requires.
        const first = (view.project?.components ?? []).find(
          (o) => (isNew(o, 'policy') || (isTweak(o) && o.area === 'policy' && itemView(o, ctx).editsList('Policy_PrereqPolicies'))) && members.has(itemView(o, ctx).ownType ?? '')
        );
        if (first && view.component && first.id !== view.component.id) continue;
        const me = view.mode === 'new' ? 'this policy' : label(own);
        out.push({
          severity: 'error',
          field,
          row: rowOf(pre),
          message: `${label(pre)} in Requires closes a loop: ${label(pre)} already requires ${me} first (${path.map(label).join(' requires ')}), so no player can ever adopt any of them. Remove ${label(pre)} from Requires.`,
        });
        break;
      }
      return out;
    },
  },
  {
    id: 'policy.place',
    areas: ['policy'],
    columns: ['PolicyBranchType', 'GridX', 'GridY', 'Level'],
    check: (view) => {
      const out: RuleIssue[] = [];
      const branch = view.get('PolicyBranchType');
      if (!set(branch)) return out;
      if (isIdeology(branch)) {
        const level = num(view.get('Level'));
        if (level !== undefined && ![1, 2, 3].includes(level)) out.push({ severity: 'warning', field: view.fieldOf('Level'), message: `its ideology tier is ${level}; tenets are tier 1, 2 or 3.` });
        return out;
      }
      const x = num(view.get('GridX'));
      const y = num(view.get('GridY'));
      if (x === undefined || y === undefined) return out;
      const field = view.fieldOf('GridX');
      const by = policyOnSameSquare(view);
      if (!by) return out;
      const panel = `the ${branchLabel(branch)} panel`;
      // The game policy it is based on, whose square it kept.
      const same = view.mode === 'new' && by.type === view.sourceType && !view.changed('GridX') && !view.changed('GridY');
      out.push({
        severity: 'warning',
        field,
        message: same
          ? `it keeps ${possessive(by.name)} place on ${panel} (the same column and row), so one icon covers the other. Set its column or row on Basics.`
          : `its place on ${panel} (column ${x}, row ${y}) is taken by ${by.own ? `${quotedName(by.name)} of this mod` : by.name}, so one icon covers the other. Pick another column or row.`,
      });
      return out;
    },
  },
  {
    id: 'belief.exactlyOneKind',
    areas: ['belief'],
    columns: [...BELIEF_KIND_COLUMNS],
    check: (view) => {
      if (!startsKnown(view)) return [];
      const kinds = BELIEF_KIND_COLUMNS.filter((col) => on(view.get(col)));
      if (kinds.length === 1) return [];
      // A new belief's kind is one pick on Basics; a change shows the five boxes.
      const field = view.mode === 'new' ? 'beliefType' : view.fieldOf(BELIEF_KIND_COLUMNS.find((col) => view.changed(col)) ?? 'Pantheon');
      const where = view.mode === 'new' ? 'on Basics' : 'under “Kind of belief”';
      return [
        {
          severity: 'error',
          field,
          message:
            kinds.length === 0
              ? `it is no kind of belief, so no religion screen offers it. Choose its kind ${where}: Pantheon, Founder, Follower, Enhancer or Reformation.`
              : `it is ${kinds.length} kinds of belief at once (${kinds.join(', ')}); a belief must be exactly one. Choose one kind ${where}.`,
        },
      ];
    },
  },
  // The game divides by these game speed numbers, so a value that reaches 0 stops it (from a scan of
  // every division by a game speed's number in the game's code). Each is refused on the speed itself, where it is set.
  {
    id: 'gameSpeed.divisors',
    areas: ['gameSpeed'],
    columns: ['OpinionDurationPercent', 'DealDuration', 'TrainPercent'],
    check: (view) => {
      const out: RuleIssue[] = [];
      const num = (col: string) => {
        const v = view.get(col);
        return v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? undefined : Math.trunc(Number(v));
      };
      const label = (col: string) => `“${columnLabel('GameSpeeds', col)}”`;
      // CvDiplomacyAI.cpp 21481, 21499, 21518, 21546, 21854: each remembered promise or war on a friend is divided by
      // (its rule × this percent).
      if (num('OpinionDurationPercent') === 0) {
        out.push({ severity: 'error', field: 'OpinionDurationPercent', message: `${label('OpinionDurationPercent')} is 0, but leaders divide by it whenever they form an opinion of another leader, so the game would stop working. Use 1 or more.` });
      }
      // CvDealAI.cpp 1017-1146: a computer player works out gold per turn by dividing a value by the deal's turns; 1464
      // divides every speed's embassy value by Standard speed's deal length.
      if (num('DealDuration') === 0) {
        const standard = view.ownType === 'GAMESPEED_STANDARD' ? ' At Standard speed this would happen at every speed, since the worth of an embassy is measured against it.' : '';
        out.push({ severity: 'error', field: 'DealDuration', message: `${label('DealDuration')} is 0, but computer players divide by a deal’s turns when they work out gold per turn in a trade, so the game would stop working.${standard} Use 1 or more.` });
      }
      // CvGame.cpp 7624-7630: the turns between "Who is winning" screens are scaled by this percent, then divided by.
      const train = num('TrainPercent');
      if (train !== undefined) {
        const set = (view.project?.components ?? []).filter((x) => isTweak(x) && x.area === 'defines').map((x) => x.columns.PROGRESS_POPUP_TURN_FREQUENCY).filter((v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v)));
        const turns = Math.trunc(Number(set.at(-1) ?? DEFINE_BY_NAME.get('PROGRESS_POPUP_TURN_FREQUENCY')?.value ?? 25));
        if (turns > 0 && Math.trunc((turns * train) / 100) === 0) {
          out.push({ severity: 'error', field: 'TrainPercent', message: `${label('TrainPercent')} is ${train}%, which cuts the ${turns} turns between “Who is winning” screens to 0, and a single-player game divides by them, so it would stop working. Use at least ${Math.ceil(100 / turns)}%, or raise the rule “${ruleTitleByName('PROGRESS_POPUP_TURN_FREQUENCY')}”.` });
        }
      }
      return out;
    },
  },
  // CvGame.cpp 308-316: the game's estimated length is the sum of the calendar's turns, and the game divides by it
  // (CvTechClasses.cpp 1521, every turn); 0 stops the game.
  {
    id: 'gameSpeed.calendarHasTurns',
    areas: ['gameSpeed'],
    lists: ['GameSpeed_Turns'],
    check: (view) => {
      // A new speed with no speed to start from (none picked, or itself) has that problem of its own: its calendar
      // comes from it.
      if (view.mode === 'new' && !view.before()?.rows('GameSpeed_Turns').length) return [];
      const total = view.rows('GameSpeed_Turns').reduce((sum, r) => sum + Math.max(0, Math.trunc(Number(r.TurnsPerIncrement ?? 0)) || 0), 0);
      return total > 0 ? [] : [{ severity: 'error', field: view.fieldOfList('GameSpeed_Turns'), message: 'its calendar has no turns, but the game divides by the number of turns it expects a game to last, so it would stop working. Add at least one step under Game length.' }];
    },
  },
  // The calendar's numbers and dates within the game's whole numbers (gameSpeedCalendar.ts
  // calendarRangeProblem cites the game's code).
  {
    id: 'gameSpeed.calendarInRange',
    areas: ['gameSpeed'],
    lists: ['GameSpeed_Turns'],
    check: (view) => {
      const problem = calendarRangeProblem(stepsOf(view.rows('GameSpeed_Turns')), startYearOf(view.project));
      return problem ? [{ severity: 'error', field: view.fieldOfList('GameSpeed_Turns'), message: problem }] : [];
    },
  },
  // CvGameCoreUtils.cpp 918-940: a step of no turns adds no month to any turn; only the last step's months count after
  // the calendar ends, so a step of no turns before it does nothing (an older project may have one).
  {
    id: 'gameSpeed.emptyStep',
    areas: ['gameSpeed'],
    lists: ['GameSpeed_Turns'],
    check: (view) => {
      const rows = view.rows('GameSpeed_Turns');
      const empty = rows.map((r, i) => ({ i, t: Math.trunc(Number(r.TurnsPerIncrement ?? 0)) || 0 })).filter((x) => x.t <= 0 && x.i < rows.length - 1);
      return empty.length === 0
        ? []
        : [{ severity: 'warning', field: view.fieldOfList('GameSpeed_Turns'), message: `its calendar’s ${empty.length === 1 ? `step ${empty[0]!.i + 1} has` : `steps ${empty.map((x) => x.i + 1).join(', ')} have`} no turns, so ${empty.length === 1 ? 'it adds' : 'they add'} nothing to a game: remove ${empty.length === 1 ? 'it' : 'them'} under Game length. Only the last step may have none: its months per turn still count after the calendar ends.` }];
    },
  },
  {
    id: 'civilization.cityNames',
    areas: ['civilization'],
    lists: ['Civilization_CityNames'],
    check: (view) => {
      const n = view.rows('Civilization_CityNames').length;
      const field = view.fieldOfList('Civilization_CityNames');
      if (n < 1) return [{ severity: 'error', field, message: 'add at least one city name (the capital).' }];
      if (n < 8) return [{ severity: 'warning', todo: true, field, message: 'fewer than 8 city names. Once they run out, the game gives your new cities names from other civilizations.' }];
      return [];
    },
  },
  {
    id: 'civilization.spyNames',
    areas: ['civilization'],
    lists: ['Civilization_SpyNames'],
    // The game takes names from the list in turn and starts it again at the end; with an empty list it asks for name -1
    // (CvEspionageClasses.cpp GetNextSpyName 942-957), a place before its list (CvInfos.cpp 2236), with its first spy.
    check: (view) => {
      const n = view.rows('Civilization_SpyNames').length;
      if (n >= 10) return [];
      // A new civilization with none is given a stand-in (generate/civilization.ts); a change that takes every name away is not.
      if (n === 0 && view.mode === 'new') return [{ severity: 'warning', todo: true, field: view.fieldOfList('Civilization_SpyNames'), message: `fewer than 10 spy names: there are none, so all its spies are called “${STAND_IN_SPY_NAME}”. The game’s civilizations have 10.` }];
      if (n === 0) return [{ severity: 'error', field: view.fieldOfList('Civilization_SpyNames'), message: 'it has no spy names. The game takes each new spy’s name from this list, and with none it will probably crash at the civilization’s first spy. Add at least one name; the game’s civilizations have 10.' }];
      const why = 'the game starts the list again when it runs out, so two of your spies can share a name';
      return [{ severity: 'warning', todo: true, field: view.fieldOfList('Civilization_SpyNames'), message: `fewer than 10 spy names: ${why}. The game’s civilizations have 10.` }];
    },
  },
  {
    id: 'trait.freeUnitTechAlone',
    // A new civilization's ability is written with it; a change to a game civilization's ability is its own area.
    areas: ['civilization', 'trait'],
    columns: ['FreeUnit', 'FreeUnitPrereqTech'],
    check: (view) => {
      const table = view.mode === 'new' ? 'Traits' : view.table;
      if (table !== 'Traits') return [];
      const unit = view.value(table, 'FreeUnit');
      const tech = view.value(table, 'FreeUnitPrereqTech');
      // A free unit with no technology is given as the game starts (CvPlayer.cpp 1355-1365, CvTraitClasses.cpp 2069-2085): nothing to say (game test G8).
      if (set(tech) && !set(unit)) {
        // It gives nothing alone (a new civilization's is not even written without a free unit), so it is no reason to stop the export.
        return [{ severity: 'warning', field: view.fieldOf('FreeUnit', table), message: `“Given when you research” is set but no free unit is chosen, so it does nothing. Choose a free unit or clear the technology.` }];
      }
      return [];
    },
  },
  {
    // A leader with no line of its own for a situation the game has no shared line for says nothing there: an empty
    // speech box when you first meet it, and when you defeat it (docs/reference/game-code/diplomacy-lines.md, Part 3).
    // A game leader's own rows count by the lines they give (a few give none).
    id: 'leader.saysSomethingWhereItMust',
    areas: ['civilization', 'leader'],
    lists: ['Diplomacy_Responses'],
    check: (view) => {
      const rows = view.rows('Diplomacy_Responses');
      const gives = (r: Record<string, string | number>) => {
        const words = String(r.Response ?? '');
        return isGameResponse(words) ? gameLinesOf(words) > 0 : words.trim() !== '';
      };
      const none = SILENT_WHEN_EMPTY.filter((t) => !rows.some((r) => r.ResponseType === t && gives(r))).map((t) => `“${situation(t)!.label}”`);
      if (none.length === 0) return [];
      // One warning for both, so a new civilization is told once.
      return [
        {
          severity: 'warning' as const,
          todo: true as const,
          field: view.fieldOfList('Diplomacy_Responses'),
          message: `What the leader says: it has no line for ${none.join(' or ')}, and the game has no shared line for ${none.length === 1 ? 'it' : 'them'}, so the leader says nothing then (an empty speech box). Add a line under “What the leader says”${view.mode === 'new' ? `, on the ${tweakOwnTabLabel('cities')} tab` : ''}.`,
        },
      ];
    },
  },
  // Game test G495: the gold price is the production price × (100 + this) / 100,
  // rounded down to whole tens, and only -1 is refused (CvCity::GetPurchaseCost, CvCity.cpp 4486-4517 and 4686-4712;
  // IsCanPurchase 12246-12291). Buying takes the price from the buyer's gold (CvCity::Purchase, ChangeGold(-price),
  // 12495), so a price below nothing pays the buyer.
  {
    id: 'goldPrice.belowNothing',
    areas: ['unit', 'building'],
    columns: ['HurryCostModifier'],
    check: (view) => {
      const value = view.get('HurryCostModifier');
      const v = Number(value);
      if (value === undefined || value === null || value === '' || !Number.isFinite(v) || v === -1 || v > -90) return [];
      const label = `“${columnLabel(view.table ?? 'Units', 'HurryCostModifier')}”`;
      if (v < -100)
        return [
          {
            severity: 'error',
            field: view.fieldOf('HurryCostModifier'),
            message: `${label} is ${v}: below -100 the gold price falls below nothing, and buying it gives the buyer gold, as much as they like. Use -100 at the lowest (free), or -1 so it cannot be bought.`,
          },
        ];
      return [
        {
          severity: 'warning',
          field: view.fieldOf('HurryCostModifier'),
          message: `${label} is ${v}: the game rounds a gold price down to whole tens, so at this number it costs nothing${v === -100 ? '' : ' or close to it (a cheap one nothing at all)'}. Use -1 if it should not be bought.`,
        },
      ];
    },
  },
  // game test G499: a unit adds its building speed to the work each turn (CvUnit::workRate, CvUnit.cpp
  // 9521-9535; CvPlot::changeBuildProgress adds nothing for 0), so at 0 it never finishes a build, even an instant one.
  // Every game unit with builds has a speed (Units.csv, Unit_Builds.csv).
  {
    id: 'unit.buildsNeedSpeed',
    areas: ['unit'],
    columns: ['WorkRate'],
    lists: ['Unit_Builds'],
    check: (view) => {
      if (view.rows('Unit_Builds').length === 0 || Number(view.get('WorkRate') ?? 0) > 0) return [];
      return [
        {
          severity: 'warning',
          field: view.fieldOf('WorkRate'),
          message: `it can build improvements, but its “${columnLabel('Units', 'WorkRate')}” is 0, so it never finishes one: the game adds that speed to the work each turn. Set it to 100, as the Worker has, or take away what it builds.`,
        },
      ];
    },
  },
  // An ancient ruin reward and where a new map places a natural wonder.
  ...RUIN_AND_WONDER_RULES,
  // Numbers the game cannot count with, and boxes that need another one.
  ...NUMBER_RULES,
  ...NEEDS_RULES,
  // Small numbers the game rounds down to nothing.
  ...ROUNDED_AWAY_RULES,
  // Victories, victory points and the World Congress.
  ...VICTORY_CONGRESS_RULES,
  // How the computer players behave.
  ...COMPUTER_PLAYER_RULES,
  // Settings outside the guided editors, now offered.
  ...OTHER_SETTINGS_RULES,
  // Where a resource comes from (a new one never comes from a random map).
  ...RESOURCE_RULES,
  // A building only given free, a gold-price change given in every city, an upgrade that leads back.
  ...FREE_ONLY_AND_UPGRADE_RULES,
  ...LEADER_RANGE_RULES,
  ...CLASS_OWNER_RULES,
  ...SETTINGS_RULES,
  ...SETTINGS_RULES_ABILITIES,
];

/** Game rules that stay with one mode (in their kind's own validator), and why. */
export const ONE_MODE_RULES: readonly { rule: string; why: string }[] = [
  { rule: 'unit: a copy moved to another domain keeps its base’s model', why: 'about the 3D model a new unit copies from its base; a change keeps its own unit’s art.' },
  { rule: 'policy: a copy of a branch opener or finisher has no branch', why: 'a new policy copied from one is adopted by nothing; the game’s opener keeps its branch.' },
  { rule: 'technology: “Leads to”', why: 'a new technology writes rows for other technologies; a change edits the other technology’s own list instead.' },
  {
    rule: 'city-state: a city look that is none of the sets',
    why: 'a change’s city look is one pick whose mix is refused by the pick’s own check (validateTweak.ts), so one error shows; a new city-state’s is checked with its kind (validateClonedComponent.ts), as a new civilization’s is.',
  },
  { rule: 'civilization: repeated city or spy names', why: 'a new civilization’s names are a typed list that may repeat; a change edits a list keyed by the name, which cannot.' },
  { rule: 'victory points award: what earns it', why: 'an award is only ever new: the game has none to change (SmallAwards is empty), so its checks stay with its kind (validateVictoryAward.ts).' },
  {
    rule: 'resolution: extra delegates for the two leaders',
    why: 'only a change to World Leader or Choose Host can set it: a new resolution is voted on Yea or Nay and never reads it, so its box is hidden there (validateTweak.ts).',
  },
  { rule: 'victory: a spaceship part no victory lists', why: 'only a change to the Science victory can remove the game’s rows of it; a new victory adds rows, never takes the game’s away (validateTweak.ts).' },
  // ./lookAlikes.ts.
  {
    rule: 'unit, building, wonder, improvement, civilization: close to a game unique, wonder or belief',
    why: 'it is about a new design looking like the game’s own; a change to a game unique is the game’s design, already the game’s own.',
  },
  {
    rule: 'unit: a unique whose upgrade changes kind',
    why: 'a new unique unit keeps the upgrade of the unit it replaces without choosing it; a change to a game unit keeps the line the game itself draws (the Pikeman to the Lancer is the game’s).',
  },
  {
    rule: 'congress name: its blanks',
    why: 'a congress name’s words are a new item’s name and a change’s new name, which are not columns of its row, so the check reads each where it is (validateClonedComponent.ts, validateTweak.ts).',
  },
  { rule: 'building: only given free, with upkeep', why: 'only a new building can be only given free (its who-can-build choice); a change keeps who can build the game’s building.' },
  { rule: 'building: only given free, keeping its base’s effects', why: 'only a new building is based on another and copies its effects; a change edits the game’s building itself.' },
];

/** Run every rule of the item's area: on a new item always, on a change when it sets something the rule reads; see the file's head. */
export function itemRuleIssues(c: ModComponent, ctx: ItemViewContext): ValidationIssue[] {
  const view = itemView(c, ctx);
  const out: ValidationIssue[] = [];
  // A change with no game row picked yet has its own problem; there is no row to check.
  // (A game row of a table whose rows hold nothing but text keys, a unit type, is known by its area's rows.)
  if (view.mode === 'existing' && (!view.ownType || !view.table || !(BASE_MAIN[view.table]?.rows[view.ownType] || (view.area !== 'defines' && tweakTargetInfo(view.area as TweakTarget).types.has(view.ownType))))) return out;
  for (const rule of ITEM_RULES) {
    if (!rule.areas.includes(view.area)) continue;
    const own = c.ext as Record<string, unknown> | undefined;
    const sets = (rule.columns ?? []).some((col) => view.changed(col)) || (rule.lists ?? []).some((t) => view.editsList(t)) || (rule.ext ?? []).some((k) => own?.[k] !== undefined) || (rule.texts ?? []).some((t) => !!c.texts?.[t]?.trim());
    if (view.mode === 'existing' && !sets) continue;
    if (view.mode === 'new' && rule.triggers && !rule.triggers.some((col) => view.changed(col))) continue;
    let issues = rule.check(view);
    // A problem it starts with is not its own: see the file's head.
    if (issues.length > 0 && !rule.byOwnType && (view.mode === 'existing' || !sets)) {
      const base = view.before();
      const had = new Set(base ? rule.check(base).map((i) => i.message) : []);
      issues = issues.filter((i) => !had.has(i.message));
    }
    for (const issue of issues) {
      const said = onThisChange(view, rule, issue);
      out.push({ severity: said.severity, componentId: c.id, field: said.field, ...(said.todo ? { todo: true as const } : {}), ...(said.row !== undefined && said.field === issue.field ? { row: said.row } : {}), message: `${messageHead(c.name)}${said.message}` });
    }
  }
  return out;
}

/**
 * A change is judged on the row as every change of this mod leaves it, so the column a problem names may be set
 * by another change. Then the message says which. Set by a change written after this one, the column cannot be
 * mended here (that change's value wins), so the problem goes to a setting of the rule this change does set;
 * set by an earlier one (or the game's), setting it here mends it, and the problem stays on its box.
 */
function onThisChange(view: ItemView, rule: ItemRule, issue: RuleIssue): RuleIssue {
  const column = issue.field;
  if (view.mode !== 'existing' || !view.table || !(rule.columns ?? []).includes(column) || view.changed(column)) return issue;
  const row = (view.project?.components ?? []).filter((x) => isTweak(x) && x.area === view.area && x.row.existing === view.ownType);
  const at = row.findIndex((x) => x.id === view.component?.id);
  const setterAt = row.map((x, i) => (x.id !== view.component?.id && itemView(x, view.context).changed(column) ? i : -1)).reduce((m, i) => Math.max(m, i), -1);
  if (setterAt < 0) return issue;
  const setter = row[setterAt]!;
  const label = columnLabel(view.table, column);
  if (setterAt < at) return { ...issue, message: `${issue.message} (“${label}” comes from ${quotedName(setter.name)}, an earlier change of this mod to it.)` };
  const here = (rule.columns ?? []).find((col) => view.changed(col)) ?? (rule.lists ?? []).find((t) => view.editsList(t));
  const field = here ? ((rule.columns ?? []).includes(here) ? view.fieldOf(here) : view.fieldOfList(here)) : column;
  return { ...issue, field, message: `${issue.message} (“${label}” is set by ${quotedName(setter.name)}, a later change of this mod to it, so change it there.)` };
}
