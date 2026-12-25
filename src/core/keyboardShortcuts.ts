/**
 * Keyboard shortcuts as one feature: every table whose rows the game makes into
 * actions with keys, the keys each ends with once this mod is loaded, and which of them clash.
 *
 * How the game picks an action when a key is pressed (the game's code, docs/reference/game-code/keyboard-shortcuts-and-post-defines.md):
 * - One list of actions is built from Commands, InterfaceModes, Builds, UnitPromotions, Specialists, Controls,
 *   Automates and Missions, sorted by OrderPriority, highest first (CvDllDatabaseUtility.cpp 801-901; the sort is
 *   std::sort, which keeps no order among equal ones, 974-1003). Controls have no OrderPriority column: 0.
 * - CvGame::GetAction (CvGame.cpp 10084-10118) walks that list and takes an action whose first key (with its Shift,
 *   Ctrl and Alt) or second key matches with a priority higher than the best so far, if canHandleAction allows it
 *   now; so the highest priority among those that can be done wins, and on equal priority the one first in the list
 *   (the higher OrderPriority).
 * - A slip at 10112: whichever key matched, the best so far becomes the action's FIRST key priority. An action pressed
 *   by its second key thus competes with the actions after it by its first key's priority.
 * - canHandleAction (CvGame.cpp 2872-2946): a control works whatever is selected (2881-2887); every other action
 *   needs the selected unit to be able to do it, so two unit actions clash only on the same kind of unit: a build
 *   needs the unit's Unit_Builds row (CvUnit.cpp 8407), a promotion a combat unit of one of its unit types
 *   (CvGameCoreUtils.cpp 262-300), and a promotion the player never chooses is never pressed (273).
 * - Specialists are in the list but have no key columns in the game's database, and no unit can join a city as one
 *   (CvUnit::canJoin returns false, CvUnit.cpp 6501-6507): left out.
 *
 * The report is worked out once per project object (a WeakMap): validation and the Mod properties summary share it.
 * Browser-safe, no React.
 */

import type { ModComponent, ModProject, TweakComponent } from './types';
import { isNew, isTweak } from './types';
import { componentTypeName, normalizeTypePrefix } from './ids';
import { andList, quotedName } from './format';
import { BASE_CHILD, BASE_MAIN } from './schema/baseRows.generated';
import { TWEAK_TARGETS, type TweakTargetInfo } from './schema/tweaks';
import { KEYS } from './schema/uiActions';
import { gameValue, itemView, viewContext, gameRowView, type ItemViewContext } from './itemView';
import { gameTypeLabel as gameNameOf } from './schema/catalog';
import { BUILD_KEYS_FIELD, SLOT_COLUMNS } from './schema/tableFields/keyWords';

/** A key with what is held with it and its priority. */
interface KeySlot {
  /** The game's name of the key (KB_A). */
  key: string;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
  priority: number;
}

/** The tables whose rows are actions with keys, in the game's order of building its list (CvDllDatabaseUtility.cpp 801-901). */
export const KEY_TABLES = ['Commands', 'InterfaceModes', 'Builds', 'UnitPromotions', 'Controls', 'Automates', 'Missions'] as const;
type KeyTable = (typeof KEY_TABLES)[number];

/** What kind of action a table's rows are, in words. */
const TABLE_NOUN: Readonly<Record<KeyTable, string>> = {
  Commands: 'unit command',
  InterfaceModes: 'unit order',
  Builds: 'worker action',
  UnitPromotions: 'promotion',
  Controls: 'keyboard control',
  Automates: 'automation button',
  Missions: 'unit action',
};

/**
 * Who can do an action: any unit, or these units. `sure` when the set is the game's own gate for it (a build's
 * `Unit_Builds`, a promotion's unit types), so a unit in both sets can be offered both; not when it is only a unit's
 * domain (an air action, an embarking one), which narrows it but does not settle it.
 */
type Who = { any: true } | { units: ReadonlySet<string>; sure: boolean };

/**
 * Pairs the game never offers the same unit: a unit that can fortify can never sleep (CvUnit::canSleep, CvUnit.cpp
 * 3777-3794: a combat unit with a defensive bonus, and any unit that can fortify, cannot sleep).
 */
const NEVER_TOGETHER: readonly (readonly [string, string])[] = [['Missions:MISSION_SLEEP', 'Missions:MISSION_FORTIFY']];

/**
 * The domain of unit a mission needs, where the game's code says so: air patrol and rebasing only an air unit
 * (CvUnit.cpp 3834, 6044), embarking and disembarking only a land unit (3987, 4049). An interface mode is the mission
 * its row names (InterfaceModes.Mission).
 */
const MISSION_DOMAIN: Readonly<Record<string, string>> = {
  MISSION_AIRPATROL: 'DOMAIN_AIR',
  MISSION_REBASE: 'DOMAIN_AIR',
  MISSION_EMBARK: 'DOMAIN_LAND',
  MISSION_DISEMBARK: 'DOMAIN_LAND',
};

/** One action with keys, as it ends once this mod is loaded. */
interface KeyedAction {
  /** `table:type`, unique. */
  id: string;
  table: KeyTable;
  type: string;
  /** Its name in words ("Upgrade", "Sky Farm"). */
  name: string;
  /** What it is and its name: the unit command “Upgrade”. */
  words: string;
  orderPriority: number;
  slots: readonly [KeySlot | null, KeySlot | null];
  /** A keyboard control: it works whatever is selected. */
  global: boolean;
  /** Why it is never pressed, if so (a promotion only given free). */
  never?: string | undefined;
  /**
   * Its first key's priority column, whatever its first key holds: the slip at CvGame.cpp 10112 reads it even when the
   * action has no first key (CvInfos.cpp 498 reads the column on its own).
   */
  firstPriority: number;
  /** A row of the game's (changed or not), with its keys and place as the game has them, before this mod. */
  game?: { slots: readonly [KeySlot | null, KeySlot | null]; orderPriority: number } | undefined;
  /** The civilization a build is only for (Improvements.SpecificCivRequired; CvPlayer::canBuild, CvPlayer.cpp 8418-8427). */
  civ?: string | undefined;
  /** This mod's item whose boxes set each slot (or its place among the buttons), with the field of its key box. */
  owners: readonly [KeyOwner | undefined, KeyOwner | undefined];
}

/** The item of this mod that gives a slot its key, and the box to go to. */
interface KeyOwner {
  componentId: string;
  componentName: string;
  field: string;
}

/** One key and held keys, as one value: "KB_A|S|C|A". */
const comboOf = (s: KeySlot) => `${s.key}|${s.shift ? 1 : 0}|${s.ctrl ? 1 : 0}|${s.alt ? 1 : 0}`;

const KEY_WORDS = new Map(KEYS.map((k) => [k.value, k.label]));
const KNOWN_KEYS = new Set(KEYS.map((k) => k.value));

/** A key with its held keys in words: "Ctrl+Shift+A". */
export function keyWords(s: Pick<KeySlot, 'key' | 'shift' | 'ctrl' | 'alt'>): string {
  return [s.ctrl ? 'Ctrl' : '', s.shift ? 'Shift' : '', s.alt ? 'Alt' : '', KEY_WORDS.get(s.key) ?? s.key].filter(Boolean).join('+');
}

const flag = (v: unknown) => v === true || (typeof v === 'number' && v !== 0) || (typeof v === 'string' && v.trim() !== '' && Number(v) !== 0 && !Number.isNaN(Number(v)));
const int = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : 0;
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/** A slot from a row's values; null when it has no key the game knows (CvHotKeyInfo::GetHotKeyInt: any other name is none). */
function slotOf(get: (column: string) => unknown, i: 0 | 1): KeySlot | null {
  const c = SLOT_COLUMNS[i];
  const key = get(c.key);
  if (typeof key !== 'string' || !KNOWN_KEYS.has(key)) return null;
  return { key, shift: flag(get(c.shift)), ctrl: flag(get(c.ctrl)), alt: flag(get(c.alt)), priority: int(get(c.priority)) };
}

const isSet = (v: unknown) => v !== undefined && v !== null && v !== '';

/** The change area of a key table, when this version of the app has one. */
function areaOf(table: KeyTable): TweakTargetInfo | undefined {
  return TWEAK_TARGETS.find((t) => t.table === table && t.target !== 'defines');
}

/** A game row's name in words: the area's picker label, else the game's name. */
function rowName(info: TweakTargetInfo | undefined, type: string): string {
  if (info) for (const g of info.groups) for (const o of g.options) if (o.value === type) return o.label;
  return gameNameOf(type);
}

// ---------------------------------------------------------------------------
// Who can do it.

/** The game's units by the builds they can do, and their unit types: read once. */
let baseUnitData: { buildsOf: Map<string, Set<string>>; combatOf: Map<string, string | undefined>; domainOf: Map<string, string | undefined> } | undefined;
function baseUnits() {
  if (baseUnitData) return baseUnitData;
  const buildsOf = new Map<string, Set<string>>();
  for (const [unit, rows] of Object.entries(BASE_CHILD.Unit_Builds?.rows ?? {})) buildsOf.set(unit, new Set(rows.map((r) => String(r[0]))));
  const combatOf = new Map<string, string | undefined>();
  const domainOf = new Map<string, string | undefined>();
  for (const unit of Object.keys(BASE_MAIN.Units?.rows ?? {})) {
    const c = gameValue('Units', unit, 'CombatClass');
    combatOf.set(unit, typeof c === 'string' && c ? c : undefined);
    const d = gameValue('Units', unit, 'Domain');
    domainOf.set(unit, typeof d === 'string' && d ? d : undefined);
  }
  return (baseUnitData = { buildsOf, combatOf, domainOf });
}

/** The units of the game and of this mod, as this mod leaves them: the builds each can do and its unit type. */
interface UnitIndex {
  buildsOf: Map<string, Set<string>>;
  combatOf: Map<string, string | undefined>;
  domainOf: Map<string, string | undefined>;
  nameOf: (unit: string) => string;
}

function unitIndex(project: ModProject, ctx: ItemViewContext): UnitIndex {
  const base = baseUnits();
  // New improvements add rows to these sets. Never change the cached game data for the next project.
  const buildsOf = new Map([...base.buildsOf].map(([unit, builds]) => [unit, new Set(builds)]));
  const combatOf = new Map(base.combatOf);
  const domainOf = new Map(base.domainOf);
  const names = new Map<string, string>();
  const prefix = ctx.prefix;
  const read = (unit: string, view: ReturnType<typeof itemView>) => {
    buildsOf.set(unit, new Set(view.rows('Unit_Builds').map((r) => String(r.BuildType))));
    const c = view.get('CombatClass');
    combatOf.set(unit, typeof c === 'string' && c ? c : undefined);
    const d = view.get('Domain');
    domainOf.set(unit, typeof d === 'string' && d ? d : undefined);
  };
  for (const c of project.components) {
    if (isNew(c, 'unit')) {
      const unit = componentTypeName('unit', c, prefix);
      names.set(unit, c.name);
      read(unit, itemView(c, ctx));
    } else if (isTweak(c) && c.area === 'unit' && c.row.existing) {
      read(c.row.existing, gameRowView('unit', c.row.existing, ctx));
    }
  }
  // A new improvement's build is written for its builders (Unit_Builds rows of their own: generate/improvement.ts).
  const added = new Map<string, Set<string>>();
  for (const c of project.components) {
    if (!isNew(c, 'improvement')) continue;
    const build = componentTypeName('build', c, prefix);
    for (const unit of c.ext.builderUnits ?? []) (added.get(unit) ?? added.set(unit, new Set()).get(unit)!).add(build);
  }
  for (const [unit, builds] of added) for (const b of builds) (buildsOf.get(unit) ?? buildsOf.set(unit, new Set()).get(unit)!).add(b);
  // A new unit copies its base's Unit_Builds rows in the game, the new improvements' rows among them, whichever file
  // runs first (a copy of the Worker gets a new improvement built by the Worker): follow each new unit's bases.
  const newUnits = new Map(project.components.filter((c) => isNew(c, 'unit')).map((c) => [componentTypeName('unit', c, prefix), c]));
  for (const [unit, c] of newUnits) {
    let base: string | undefined = 'new' in c.row ? c.row.new : undefined;
    const seen = new Set<string>();
    while (base && !seen.has(base)) {
      seen.add(base);
      for (const b of added.get(base) ?? []) (buildsOf.get(unit) ?? buildsOf.set(unit, new Set()).get(unit)!).add(b);
      const next = newUnits.get(base);
      base = next && 'new' in next.row ? next.row.new : undefined;
    }
  }
  return { buildsOf, combatOf, domainOf, nameOf: (u) => names.get(u) ?? gameNameOf(u) };
}

// ---------------------------------------------------------------------------
// The actions.

/** The words of each table's rows, for the report and messages. */
function actionWords(table: KeyTable, name: string): string {
  return `the ${TABLE_NOUN[table]} ${quotedName(name)}`;
}

interface Built {
  actions: KeyedAction[];
  ctx: ItemViewContext;
  project: ModProject;
  /** Who can do each unit action, worked out on first use. */
  who: (a: KeyedAction) => Who;
  units: () => UnitIndex;
}

/** The last change of a game row that sets one of these columns, as the owner of a slot. */
function ownerOf(changes: readonly TweakComponent[], columns: readonly string[], field: string): KeyOwner | undefined {
  for (let i = changes.length - 1; i >= 0; i--) {
    const c = changes[i]!;
    if (columns.some((col) => isSet(c.columns[col]))) return { componentId: c.id, componentName: c.name, field };
  }
  return undefined;
}

/**
 * The game's build that makes an improvement, the first in the table's order, as the scalar subquery by which a new
 * improvement's build borrows its place among the buttons reads it (generate/improvement.ts), or undefined.
 */
export function baseBuildOf(improvementType: string): string | undefined {
  const builds = Object.keys(BASE_MAIN.Builds?.rows ?? {}).filter((b) => gameValue('Builds', b, 'ImprovementType') === improvementType);
  return builds[0];
}

/** Two slots alike: the same key, held keys and priority. */
const sameSlot = (a: KeySlot | null, b: KeySlot | null) => (!a && !b) || (!!a && !!b && comboOf(a) === comboOf(b) && a.priority === b.priority);

/**
 * Why a promotion is never pressed: one only given free is never offered (CvGameCoreUtils.cpp 273), and a Great
 * General's is only given by its leader, never chosen with a key (CvUnit::canPromote, CvUnit.cpp 8694-8704).
 */
function promotionNever(get: (column: string) => unknown): string | undefined {
  if (flag(get('CannotBeChosen'))) return 'it is only given, never chosen';
  if (flag(get('Leader'))) return 'only a leader gives it';
  return undefined;
}

/** The civilization a game build is only for, from its improvement (Improvements.SpecificCivRequired, CivilizationType). */
function buildCiv(build: string, ctx: ItemViewContext): string | undefined {
  const imp = gameValue('Builds', build, 'ImprovementType');
  if (typeof imp !== 'string' || !imp) return undefined;
  const view = gameRowView('improvement', imp, ctx);
  if (!flag(view.get('SpecificCivRequired'))) return undefined;
  const civ = view.get('CivilizationType');
  return typeof civ === 'string' && civ ? civ : undefined;
}

function buildActions(project: ModProject): Built {
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const ctx = viewContext(project, prefix);
  const actions: KeyedAction[] = [];
  const changesBy = new Map<string, TweakComponent[]>();
  for (const c of project.components) {
    if (!isTweak(c) || c.area === 'defines' || !c.row.existing) continue;
    const k = `${c.area}\u0000${c.row.existing}`;
    (changesBy.get(k) ?? changesBy.set(k, []).get(k)!).push(c);
  }
  const slotColumns = (i: 0 | 1) => Object.values(SLOT_COLUMNS[i]) as string[];

  for (const table of KEY_TABLES) {
    const info = areaOf(table);
    const rows = Object.keys(BASE_MAIN[table]?.rows ?? {});
    for (const type of rows) {
      const changes = info ? (changesBy.get(`${info.target}\u0000${type}`) ?? []) : [];
      const view = changes.length && info ? gameRowView(info.target, type, ctx) : undefined;
      const get = (column: string) => (view ? view.get(column) : gameValue(table, type, column));
      const slots = [slotOf(get, 0), slotOf(get, 1)] as const;
      if (!slots[0] && !slots[1]) continue;
      const pure = (column: string) => gameValue(table, type, column);
      const gameSlots = [slotOf(pure, 0), slotOf(pure, 1)] as const;
      const sameOrder = int(get('OrderPriority')) === int(pure('OrderPriority'));
      // A key is the mod's when its changes leave it other than the game has it: the key, held keys or priority, or its
      // place among the buttons, which decides a tie (its key box is where to look). Left as the game has it, it is not.
      const owners = ([0, 1] as const).map((i) =>
        slots[i] && !(sameOrder && sameSlot(slots[i], gameSlots[i])) ? ownerOf(changes, [...slotColumns(i), 'OrderPriority'], SLOT_COLUMNS[i].key) : undefined
      ) as [KeyOwner | undefined, KeyOwner | undefined];
      const name = rowName(info, type);
      actions.push({
        id: `${table}:${type}`,
        table,
        type,
        name,
        words: actionWords(table, name),
        orderPriority: int(get('OrderPriority')),
        slots,
        global: table === 'Controls',
        never: table === 'UnitPromotions' ? promotionNever(get) : undefined,
        firstPriority: int(get('HotKeyPriority')),
        game: { slots: gameSlots, orderPriority: int(gameValue(table, type, 'OrderPriority')) },
        civ: table === 'Builds' ? buildCiv(type, ctx) : undefined,
        owners,
      });
    }
  }

  // This mod's new promotions (their own columns over what they copy) and the builds its new improvements write.
  for (const c of project.components) {
    if (isNew(c, 'promotion')) {
      const view = itemView(c, ctx);
      const get = (column: string) => view.get(column);
      const slots = [slotOf(get, 0), slotOf(get, 1)] as const;
      if (!slots[0] && !slots[1]) continue;
      const owner = (i: 0 | 1): KeyOwner | undefined => (slots[i] ? { componentId: c.id, componentName: c.name, field: SLOT_COLUMNS[i].key } : undefined);
      actions.push({
        id: `UnitPromotions:${componentTypeName('promotion', c, prefix)}`,
        table: 'UnitPromotions',
        type: componentTypeName('promotion', c, prefix),
        name: c.name,
        words: actionWords('UnitPromotions', c.name),
        orderPriority: int(get('OrderPriority')),
        slots,
        global: false,
        never: promotionNever(get),
        firstPriority: int(get('HotKeyPriority')),
        owners: [owner(0), owner(1)],
      });
    } else if (isNew(c, 'improvement')) {
      const keys = c.ext.buildKeys ?? {};
      const get = (column: string) => keys[column];
      const slots = [slotOf(get, 0), slotOf(get, 1)] as const;
      if (!slots[0] && !slots[1]) continue;
      const owner = (i: 0 | 1): KeyOwner | undefined => (slots[i] ? { componentId: c.id, componentName: c.name, field: `${BUILD_KEYS_FIELD}.${SLOT_COLUMNS[i].key}` } : undefined);
      const build = componentTypeName('build', c, prefix);
      // Its place among the buttons: its own, else its base improvement's build's (generate/improvement.ts borrows it).
      const baseBuild = baseBuildOf(c.row.new);
      const order = keys.OrderPriority !== undefined && keys.OrderPriority !== null && keys.OrderPriority !== '' ? keys.OrderPriority : baseBuild ? gameValue('Builds', baseBuild, 'OrderPriority') : 0;
      actions.push({
        id: `Builds:${build}`,
        table: 'Builds',
        type: build,
        name: c.name,
        words: actionWords('Builds', c.name),
        orderPriority: int(order),
        slots,
        global: false,
        firstPriority: int(get('HotKeyPriority')),
        civ: c.ext.availability.mode === 'unique' ? (project.components.find((x) => x.id === (c.ext.availability as { civilizationComponentId: string | null }).civilizationComponentId)?.id ?? 'this mod') : undefined,
        owners: [owner(0), owner(1)],
      });
    }
  }

  let units: UnitIndex | undefined;
  const getUnits = () => (units ??= unitIndex(project, ctx));
  const whoMemo = new Map<string, Who>();
  const who = (a: KeyedAction): Who => {
    const known = whoMemo.get(a.id);
    if (known) return known;
    let w: Who = { any: true };
    const unitsWhere = (keep: (unit: string) => boolean) => new Set([...getUnits().combatOf.keys()].filter(keep));
    if (a.table === 'Builds') {
      const set = new Set<string>();
      for (const [unit, builds] of getUnits().buildsOf) if (builds.has(a.type)) set.add(unit);
      w = { units: set, sure: true };
    } else if (a.table === 'UnitPromotions') {
      const own = project.components.find((c) => isNew(c, 'promotion') && componentTypeName('promotion', c, prefix) === a.type);
      const rows = own
        ? itemView(own, ctx).rows('UnitPromotions_UnitCombats')
        : areaOf('UnitPromotions')
          ? gameRowView('promotion', a.type, ctx).rows('UnitPromotions_UnitCombats')
          : [];
      const combats = new Set(rows.map((r) => String(r.UnitCombatType)));
      // A combat unit of one of its unit types (isPromotionValid, CvGameCoreUtils.cpp 262-300).
      w = { units: unitsWhere((u) => combats.has(getUnits().combatOf.get(u) ?? '')), sure: true };
    } else {
      const mission = a.table === 'Missions' ? a.type : a.table === 'InterfaceModes' ? gameValue('InterfaceModes', a.type, 'Mission') : undefined;
      const domain = typeof mission === 'string' ? MISSION_DOMAIN[mission] : undefined;
      if (domain) w = { units: unitsWhere((u) => getUnits().domainOf.get(u) === domain), sure: false };
    }
    whoMemo.set(a.id, w);
    return w;
  };
  return { actions, ctx, project, who, units: getUnits };
}

/**
 * Whether two actions can be offered to the same unit, in words to follow "which": a unit both sets hold and both
 * settle (`a Worker can do too`), a unit that may do both where the game's code leaves it open, or undefined when no
 * unit can do both.
 */
function sharedUnit(a: Who, b: Who, units: () => UnitIndex): string | undefined {
  const sets = [a, b].filter((w): w is { units: ReadonlySet<string>; sure: boolean } => 'units' in w);
  if (sets.some((w) => w.units.size === 0)) return undefined;
  if (sets.length < 2) return MAY;
  const both = [...sets[0]!.units].filter((u) => sets[1]!.units.has(u));
  if (both.length === 0) return undefined;
  if (!sets.every((w) => w.sure)) return MAY;
  const u = both.includes('UNIT_WORKER') ? 'UNIT_WORKER' : both.sort()[0]!;
  return `a ${units().nameOf(u)} can do too`;
}

/** Where 5CAM cannot tell from the game's code whether one unit can do both (said once in Mod properties). */
export const MAY = 'a unit may also be able to do';

// ---------------------------------------------------------------------------
// Who wins.

/** One action pressed by a key combination: which of its slots carry it. */
interface Pressed {
  action: KeyedAction;
  matches: readonly [boolean, boolean];
}

function matchingPriority(p: Pressed): number {
  return Math.max(p.matches[0] ? p.action.slots[0]!.priority : -Infinity, p.matches[1] ? p.action.slots[1]!.priority : -Infinity);
}

/**
 * The winner without the game's slip is the highest matching priority, then highest button place. For the
 * actual winner, process one place at a time. The winner at the end of each place is all the game carries
 * forward: it supplies the first priority even when only the second key matched (CvGame.cpp 10112).
 * This avoids sampling the first few permutations and missing a winner in a later ordering.
 */
function winners(pressed: readonly Pressed[]): { actual: KeyedAction[]; intended: KeyedAction[]; uncertain?: boolean } {
  const high = Math.max(-1, ...pressed.map(matchingPriority));
  const best = pressed.filter((p) => high >= 0 && matchingPriority(p) === high);
  const first = Math.max(...best.map((p) => p.action.orderPriority));
  const intended = best.filter((p) => p.action.orderPriority === first).map((p) => p.action);
  const ordinary = (p: Pressed) => matchingPriority(p) === p.action.firstPriority;
  if (pressed.every(ordinary)) return { actual: intended, intended };

  const blocks = new Map<number, Pressed[]>();
  for (const p of pressed) (blocks.get(p.action.orderPriority) ?? blocks.set(p.action.orderPriority, []).get(p.action.orderPriority)!).push(p);
  type Winner = KeyedAction | undefined;
  let previous = new Set<Winner>([undefined]);
  for (const [, block] of [...blocks.entries()].sort((a, b) => b[0] - a[0])) {
    if (block.every(ordinary)) {
      const priority = Math.max(...block.map(matchingPriority));
      const next = new Set<Winner>();
      for (const w of previous) {
        if (priority <= (w?.firstPriority ?? -1)) next.add(w);
        else for (const p of block) if (matchingPriority(p) === priority) next.add(p.action);
      }
      previous = next;
      continue;
    }
    // Only a tie with a second key that changes the stored priority needs the subset walk.
    // Bound it for pathological mods. Never claim the intended winner is necessarily the real one.
    if (block.length > 8) return { actual: [], intended, uncertain: true };
    const size = 1 << block.length;
    const states = Array.from({ length: size }, () => new Set<Winner>());
    states[0] = previous;
    for (let mask = 0; mask < size; mask++) {
      block.forEach((p, i) => {
        const bit = 1 << i;
        if (mask & bit) return;
        const next = states[mask | bit]!;
        for (const w of states[mask]!) next.add(matchingPriority(p) > (w?.firstPriority ?? -1) ? p.action : w);
      });
    }
    previous = states[size - 1]!;
  }
  return { actual: [...previous].filter((a): a is KeyedAction => !!a), intended };
}

// ---------------------------------------------------------------------------
// The report.

/** Another action sharing a key with one of this mod's, that can be live at the same time. */
interface ShortcutRival {
  action: KeyedAction;
  /** Which of its keys it is (0 first, 1 second). */
  slot: 0 | 1;
  /** Why both can be live at once, in words to follow "which" ("a Worker can do too"). */
  together: string;
  /** Both are the game's own rows and the game already gives both this key: the game's own sharing, not the mod's. */
  inGame: boolean;
}

/** A key of this mod's that another action can be live with. */
interface ShortcutClash {
  action: KeyedAction;
  slot: 0 | 1;
  owner: KeyOwner;
  combo: string;
  /** The key and held keys in words. */
  keyWords: string;
  rivals: ShortcutRival[];
  /** Who wins when all can be done, in words. */
  winnerWords: string;
  /** The game's slip changes the winner here, in words; undefined when it does not. */
  slipWords?: string | undefined;
  /** Some rival shares the key because of this mod (not only the game's own sharing): a warning on the key box. */
  warn: boolean;
}

/** A key this mod gives an action, with its clashes. */
export interface ModShortcut {
  action: KeyedAction;
  slot: 0 | 1;
  owner: KeyOwner;
  keyWords: string;
  clash?: ShortcutClash | undefined;
}

interface KeyboardShortcutReport {
  /** Every key this mod sets or whose winner it changes, in the project's order. */
  mine: ModShortcut[];
  /** The clashes the mod makes (`warn`), each a warning on its key box; the game's own sharing is only in `mine`. */
  clashes: ShortcutClash[];
  /** Every key combination in use once the mod is loaded, in words, with what uses it. */
  taken: { keyWords: string; users: string[] }[];
}

/** The rule in words, as the hint and the report say it. */
export const WHO_WINS_RULE =
  'When a key is pressed, the game does the action with the highest key priority among those that can be done at that moment; on equal priority, the one placed first among the buttons.';

/** Why two actions can be live together, or undefined when they never are. */
function together(a: KeyedAction, b: KeyedAction, built: Built): string | undefined {
  if (a.never || b.never) return undefined;
  // Said of `b`, after "which": a control works whatever is selected (CvGame.cpp 2881-2887).
  if (b.global) return 'works whatever is selected';
  if (a.global) return 'a selected unit can do';
  if (NEVER_TOGETHER.some(([x, y]) => (a.id === x && b.id === y) || (a.id === y && b.id === x))) return undefined;
  // Two builds for two different civilizations are never one player's (CvPlayer::canBuild, CvPlayer.cpp 8418-8427).
  if (a.civ && b.civ && a.civ !== b.civ) return undefined;
  return sharedUnit(built.who(a), built.who(b), built.units);
}

function winnerWords(clash: { action: KeyedAction; slot: 0 | 1 }, rivals: readonly ShortcutRival[], combo: string): { winner: string; slip?: string | undefined } {
  const pressed: Pressed[] = [clash.action, ...rivals.map((r) => r.action)]
    .filter((a, i, all) => all.indexOf(a) === i)
    .map((action) => ({ action, matches: [0, 1].map((i) => !!action.slots[i] && comboOf(action.slots[i]!) === combo) as [boolean, boolean] }));
  const { actual, intended, uncertain } = winners(pressed);
  if (uncertain) return { winner: 'Too many actions share this key and the same place among the buttons, so 5CAM cannot tell which one wins. Give them different places or keys.' };
  // An action by its kind and name (the unit order “Embark” and the unit action “Embark” are two).
  const name = (a: KeyedAction) => a.words;
  let winner: string;
  if (actual.length > 5) winner = `When all of them can be done, one of these ${actual.length} wins: ${actual.map(name).join(', ')}. The game does not fix which comes first among buttons in the same place.`;
  else if (actual.length === 1) winner = `When all of them can be done, ${name(actual[0]!)} wins.`;
  else if (actual.length > 1)
    winner = `When all of them can be done, ${actual.map(name).join(' or ')} wins: the game does not fix which comes first among buttons in the same place.`;
  else winner = 'None of them wins: no priority is 0 or more.';
  const same = actual.length === intended.length && actual.every((a) => intended.includes(a));
  const slip = same
    ? undefined
    : `A slip in the game decides this: an action pressed by its second key then competes by its first key’s priority, so ${actual.map(name).join(' or ') || 'none'} wins where ${intended.map(name).join(' or ') || 'none'} would.`;
  return { winner, slip };
}

function report(project: ModProject): KeyboardShortcutReport {
  const built = buildActions(project);
  const byCombo = new Map<string, { action: KeyedAction; slot: 0 | 1 }[]>();
  for (const a of built.actions) {
    a.slots.forEach((s, i) => {
      if (!s) return;
      const k = comboOf(s);
      (byCombo.get(k) ?? byCombo.set(k, []).get(k)!).push({ action: a, slot: i as 0 | 1 });
    });
  }
  const mine: ModShortcut[] = [];
  const clashes: ShortcutClash[] = [];
  for (const a of built.actions) {
    ([0, 1] as const).forEach((i) => {
      const s = a.slots[i];
      const owner = a.owners[i];
      if (!s || !owner) return;
      const combo = comboOf(s);
      const rivals: ShortcutRival[] = [];
      // The game already gave both this key (each the game's row): its own sharing, not the mod's.
      const hadIt = (x: KeyedAction, slot: 0 | 1) => !!x.game?.slots[slot] && comboOf(x.game.slots[slot]!) === combo;
      for (const other of byCombo.get(combo) ?? []) {
        if (other.action === a) continue;
        const why = together(a, other.action, built);
        if (why) rivals.push({ action: other.action, slot: other.slot, together: why, inGame: hadIt(a, i) && hadIt(other.action, other.slot) });
      }
      const entry: ModShortcut = { action: a, slot: i, owner, keyWords: keyWords(s) };
      if (rivals.length > 0) {
        const words = winnerWords({ action: a, slot: i }, rivals, combo);
        const warn = rivals.some((r) => !r.inGame);
        entry.clash = { action: a, slot: i, owner, combo, keyWords: keyWords(s), rivals, winnerWords: words.winner, slipWords: words.slip, warn };
        if (warn) clashes.push(entry.clash);
      }
      mine.push(entry);
    });
  }
  const order = new Map(project.components.map((c, i) => [c.id, i]));
  mine.sort((x, y) => (order.get(x.owner.componentId) ?? 0) - (order.get(y.owner.componentId) ?? 0));
  clashes.sort((x, y) => (order.get(x.owner.componentId) ?? 0) - (order.get(y.owner.componentId) ?? 0));
  const taken = [...byCombo.values()]
    .map((list) => ({ keyWords: keyWords(list[0]!.action.slots[list[0]!.slot]!), users: [...new Set(list.map((u) => u.action.words))] }))
    .sort((x, y) => x.keyWords.localeCompare(y.keyWords));
  return { mine, clashes, taken };
}

const memo = new WeakMap<ModProject, KeyboardShortcutReport>();

/** The keyboard shortcuts of the project, worked out once per project object. */
export function keyboardShortcutReport(project: ModProject): KeyboardShortcutReport {
  const known = memo.get(project);
  if (known) return known;
  const r = report(project);
  memo.set(project, r);
  return r;
}

/** A clash as a problem's words: what shares the key, why both can be live, the rule and who wins. */
export function clashMessage(c: ShortcutClash, project: ModProject): string {
  const component = project.components.find((x) => x.id === c.owner.componentId);
  const whose = component ? `${quotedName(component.name)}: ` : '';
  const which = c.slot === 0 ? 'key' : 'second key';
  const own = isOwnItem(component) ? `its ${which} ${c.keyWords}` : `the ${which} ${c.keyWords} of ${c.action.words}`;
  // The others grouped by why each can be live with it, in the order first met.
  const byWhy = new Map<string, string[]>();
  for (const r of c.rivals) (byWhy.get(r.together) ?? byWhy.set(r.together, []).get(r.together)!).push(`${r.action.words}${r.slot === 1 ? ' (its second key)' : ''}${r.inGame ? ' (shared in the game already)' : ''}`);
  const others = [...byWhy].map(([why, list]) => `${andList(list)}, which ${list.length > 1 ? why.replace(/^works /, 'work ') : why}`);
  return (
    `${whose}${own} is also the key of ${clauses(others)}. ${WHO_WINS_RULE} ${c.winnerWords}` +
    (c.slipWords ? ` ${c.slipWords}` : '') +
    ' Choose another key or held key, or set the priorities so the one you want wins (Mod properties, Keyboard shortcuts, lists every key in use).'
  );
}

const isOwnItem = (c: ModComponent | undefined) => !!c && !isTweak(c);

/** Clauses with commas of their own: "a", "a; and b", "a; b; and c". */
function clauses(list: readonly string[]): string {
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join('; ')}; and ${list.at(-1)}`;
}
