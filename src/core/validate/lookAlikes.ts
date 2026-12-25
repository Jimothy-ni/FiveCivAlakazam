/**
 * Two things easily missed in a new civilization, as checks the app
 * runs itself. Both hold for a new item only, so they stay out of ./itemRules
 * (ONE_MODE_RULES says why):
 *
 * - A look-alike of a game unique: a new civilization's ability, unique units, unique buildings, wonders and
 *   improvements, compared with every game civilization's ability, unique units, unique buildings and unique
 *   improvements, with every world and national wonder, and with every pantheon and belief. One model over
 *   the item views and the child-table specs, with no table of its own: see {@link signature} and {@link LOOK_ALIKE}.
 * - An upgrade that changes kind: a unique unit that upgrades, as the unit it replaces does, into a unit of another
 *   kind (the Pikeman's line runs on to the Lancer). The kind is read from the game's data: the unit's combat type, by
 *   family (gunpowder carries on melee, armour mounted), and its domain. A unit upgrades to its civilization's unit of the
 *   class its own Unit_ClassUpgrades row names (CvUnit.cpp 9017-9040, getCivilizationUnits), and a new unit copies its
 *   base's rows (generate: `Unit_ClassUpgrades_5CAM_Clone`), so a unique Pikeman upgrades to the Lancer unless it sets its
 *   own (in-game confirmation: game test G490).
 *
 * Both are warnings: a modder may want either.
 */

import type { ChildRow, ModComponent, TweakTarget, ValidationIssue } from '../types';
import { isNew } from '../types';
import { gameRowView, itemView, ownTypeName, viewOfType, type ItemView, type ItemViewContext } from '../itemView';
import { childTableSpec, choiceLabel, describeChildRow } from '../schema/childTables';
import type { ChildTableSpec } from '../schema/childTables/types';
import { tweakTargetInfo } from '../schema/tweaks';
import { columnLabel, columnWords, TABLE_FIELDS } from '../schema/tableFields';
import { columnGroupColumns, type ColumnChoices } from '../schema/tableFields/types';
import { columnKind, knownTableColumns, civShortLabel, gameTypeLabel } from '../schema/catalog';
import { baseRow } from '../schema/baseRows';
import { ERAS, GREAT_WORK_SLOT_TYPES } from '../schema/civ5data';
import { MANAGED_COLUMNS } from '../schema/managedColumns';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { DB_BELIEFS, DB_BUILDING_CLASSES, DB_BUILDINGS, DB_IMPROVEMENTS, DB_TRAITS, DB_UNIT_AIS, DB_UNIT_CLASSES, DB_UNIT_COMBATS, DB_UNITS } from '../schema/civ5db.generated';
import { listWords } from '../schema/listWords';
import { givesPromotion } from './itemRules';
import { civilizationUnits, firstUpgrade } from './freeOnlyAndUpgradeRules';
import { changesNothing } from './validateReadiness';
import { listPlace, PARTS } from '../schema/listPlacement';
import { andList, humanizeType, possessive, withThe, quotedName } from '../format';
import { BELIEF_KIND_COLUMNS } from '../schema/tableFields/beliefs';

// ---------------------------------------------------------------------------
// Look-alikes.

/**
 * What "near-identical" means, in one place.
 *
 * Two effects are alike when they give the same promotion (a promotion is an effect in itself, however it is given: a
 * wonder's free promotion, an ability's promotion for some kinds of unit), or when they are of the same kind (the same
 * list, its table named without the owner's part, so the ability's Trait_ImprovementYieldChanges and a pantheon's
 * Belief_ImprovementYieldChanges are one kind; or the same column of the row), name the same things (every column that
 * is not a number: the improvement, the yield) and each number (a column's: how far it moves from what the item replaces,
 * or from the table's usual value) is within `tolerance` of the larger, of the same sign. A unit's or building's column
 * is alike only between items replacing the same one, and so is a list effect `common` or more game items have
 * (+Culture in the city: the Wat's, the Mud Pyramid Mosque's, the Mughal Fort's).
 *
 * An effect is weak evidence when it only moves a number the replaced item (or the table's usual row) already has: a
 * stronger Spearman, a cheaper Walls. It flags nothing alone unless it is the design's only effect and the whole of the
 * game item (a Spearman 2 stronger is the Hoplite; 1 stronger is not the Immortal, which also heals faster).
 *
 * Two cases:
 * - Close to: a design has at least `share` of a game item's effects, they make at least `ownShare` of the design's
 *   own, and one of them is distinctive: more than weak evidence, and no other game item has one alike (the Wat's +3
 *   Culture; not an improvement's +1 Food, which the Terrace Farm, the Kasbah and the Farm all have: for likeness the
 *   game's ordinary improvements count too). Weak evidence alone flags
 *   only a design of that one effect that is the whole of the game item.
 * - Shares: a design has a distinctive effect of a game item (Shoshone's extra land for new cities, Morocco's Gold per
 *   trade partner, the Inca's faster hills movement), whatever else either has.
 */
export const LOOK_ALIKE = { tolerance: 0.25, share: 0.5, ownShare: 0.5, common: 2 } as const;

/** One effect of an item: its kind, what it names, its numbers, and the words and box a message gives it. */
interface Effect {
  kind: string;
  /** What it names, as one or more alternatives (rows that differ only in one name, made one effect). */
  targets: string[];
  numbers: number[];
  /** What it replaces (a unit's or building's plain one; '' for the rest): see {@link LOOK_ALIKE}. */
  scope: string;
  /** The promotion it gives, if it gives one. */
  gives?: string | undefined;
  /** It only moves a number the replaced item or the usual row already has: weak evidence ({@link LOOK_ALIKE}). */
  weak: boolean;
  /** In words: a column's label and value ("Combat strength 13"), a row's words ("+3 Culture in this city"). */
  words: string;
  /** A column's label and value apart, so a message can give both sides ("Combat strength 12 (the Hoplite: 13)"). */
  label?: string | undefined;
  value?: string | undefined;
  /** The list or column it comes from, for "Go to" on the new item. */
  table: string;
  column?: string | undefined;
}

/** What kind of game item a unique is, and so what a design is compared with. */
type UniqueArea = 'unit' | 'building' | 'wonder' | 'improvement' | 'trait' | 'belief';

/** A game unique, ready to compare: its name in words and its own effects. */
interface GameUnique {
  type: string;
  /** "Siam’s Wat", "the pantheon God of the Sea", "the world wonder Himeji Castle". */
  words: string;
  /** Its own name alone, for both sides of a number ("the Hoplite: 13"). */
  name: string;
  area: UniqueArea;
  effects: Effect[];
}

/** Nothing, as the game reads a cell: no value, 0, No. */
const blank = (v: unknown) => v === undefined || v === null || v === '' || v === 0 || v === '0' || v === false;
const same = (a: unknown, b: unknown) => (blank(a) && blank(b)) || String(a) === String(b);
/** A list's kind, without the owner's part of its table's name (Unit_FreePromotions → FreePromotions). */
const listKind = (table: string) => table.replace(/^[A-Za-z]+?_/, '');

/** The lists of an area whose rows are effects in the game (the specs' role; AI weights and plumbing are not a design). */
function effectLists(area: TweakTarget): ChildTableSpec[] {
  return tweakTargetInfo(area)
    .childTables.map((t) => childTableSpec(t.table))
    // A list of words (a unit's own names) is no effect.
    .filter((s): s is ChildTableSpec => !!s && s.role === 'effect' && !NOT_EFFECT_LISTS[s.table] && !whatItNeeds(area, s.table) && !s.columns.some((c) => c.kind === 'words' || c.kind === 'text'));
}

/** A list the editor places with what an item needs or where and how it may be had (a building's needed buildings and resources), by its place (listPlacement.ts). */
function whatItNeeds(area: TweakTarget, table: string): boolean {
  const place = listPlace(area, 'new', table) ?? listPlace(area, 'change', table);
  return !!place && (place.part === PARTS.needs || place.tab === 'where' || place.tab === 'buying');
}

/**
 * The groups of a row's boxes that say what an item is or when and where it may be had, not what it does: a belief's
 * kind and conditions, a unit's kind, where a building or an improvement may be placed, what it needs, when and how it
 * is bought, its looks. Read from the boxes' own groups (tableFields), so a new box joins its group's side.
 */
const NOT_EFFECT_GROUPS: ReadonlySet<string> = new Set(['type', 'conditions', 'where', 'site', 'needs', 'when', 'buying', 'buyingRules', 'display', 'art', 'look', 'wonderPicture', 'placement', 'ruins']);
/**
 * Boxes outside those groups that are no effect either, with why: an improvement's own placement and owner boxes are its
 * featured boxes, not a group's (tableFields/improvements.ts).
 */
const WHERE_BUILT = 'where it may be built, not what it does';
const NOT_EFFECT_COLUMNS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  Units: { FaithCost: 'twice the production cost in every game unit: it follows the cost', AdvancedStartCost: 'a price in Advanced Start set-ups only' },
  Improvements: {
    SpecificCivRequired: 'who may build it, not what it does',
    CivilizationType: 'who may build it, not what it does',
    HillsMakesValid: WHERE_BUILT,
    Water: WHERE_BUILT,
    OutsideBorders: WHERE_BUILT,
    InAdjacentFriendly: WHERE_BUILT,
    OnlyCityStateTerritory: WHERE_BUILT,
    IgnoreOwnership: WHERE_BUILT,
  },
};
/** Lists of effects by their spec that say where an item may be built, not what it does. */
const NOT_EFFECT_LISTS: Readonly<Record<string, string>> = {
  Improvement_ValidTerrains: WHERE_BUILT,
  Improvement_ValidFeatures: WHERE_BUILT,
  Improvement_ValidImprovements: WHERE_BUILT,
};

/** The columns of an area's row that are a design: each a box of the one word source in a group of effects, not one the app sets itself, no text. */
const designColumnsCache = new Map<string, string[]>();
function designColumns(table: string): string[] {
  let found = designColumnsCache.get(table);
  if (found) return found;
  const managed = MANAGED_COLUMNS[table];
  const groupOf = new Map<string, string>();
  for (const g of TABLE_FIELDS[table]?.groups ?? []) for (const col of columnGroupColumns([g])) groupOf.set(col, g.id);
  found = (knownTableColumns(table) ?? []).filter((col) => {
    const kind = columnKind(table, col);
    const group = groupOf.get(col);
    // Not a belief's kind (a pantheon, a founder belief): what it is, not what it does.
    const beliefKind = table === 'Beliefs' && (BELIEF_KIND_COLUMNS as readonly string[]).includes(col);
    return (
      // A box the game never reads (its words say "no effect": the Great Wall's nuclear immunity) is no effect.
      !!columnWords(table, col) && !columnWords(table, col)!.spec.noEffect && !managed?.has(col) && !beliefKind && !(group && NOT_EFFECT_GROUPS.has(group)) && !NOT_EFFECT_COLUMNS[table]?.[col] &&
      (kind === 'number' || kind?.startsWith('ref:')) && !/^PrereqTech|^ObsoleteTech/.test(col)
    );
  });
  designColumnsCache.set(table, found);
  return found;
}

/** A column's value in words: its box's choice label, else the game's name for it (UNITCOMBAT_NAVALRANGED → Naval ranged). */
function valueWords(table: string, col: string, v: unknown): string {
  if (typeof v !== 'string') return String(v);
  const words = columnWords(table, col);
  return (words?.box === 'select' ? choiceLabel(words.spec as ColumnChoices, v) : undefined) ?? OTHER_LABELS.get(v) ?? gameTypeLabel(v);
}
/** Names the catalogue's gameTypeLabel does not hold: unit kinds, AI roles, unit and building classes, Great Work slots, eras. */
const OTHER_LABELS = new Map<string, string>(
  [DB_UNIT_COMBATS, DB_UNIT_AIS, DB_UNIT_CLASSES, DB_BUILDING_CLASSES, ERAS].flatMap((rows) => (rows as readonly { type: string; label: string }[]).map((r) => [r.type, r.label] as [string, string])).concat(GREAT_WORK_SLOT_TYPES.map((s) => [s.type, s.label]))
);

/** A ref value as the game names it: this mod's copy of a game row (a promotion copied from Ski Infantry) by that row. */
function asGameType(table: string | undefined, value: unknown, ctx: ItemViewContext): unknown {
  if (!table || typeof value !== 'string' || !value) return value;
  const own = viewOfType(table, value, ctx);
  return own?.mode === 'new' && own.sourceType ? own.sourceType : value;
}

/**
 * An item's own effects: the design columns of its row and the rows of its effect lists, less what `plain` (the unit or
 * building it replaces; none for the rest) has the same. `table` is the row's table (a civilization's ability is its
 * Traits row), `area` the area whose lists it has, `scope` what a column's effect is tied to (a unit's strength means
 * something only against the units of its class). Rows that differ only in one name are one effect (Songhai's
 * Amphibious for each kind of land unit).
 */
function signature(view: ItemView, table: string, area: TweakTarget, plain: ItemView | undefined, scope: string, ctx: ItemViewContext): Effect[] {
  const out: Effect[] = [];
  const usual = BASE_MAIN[table]?.usual ?? {};
  for (const col of designColumns(table)) {
    const v = view.value(table, col);
    const was = plain ? plain.value(table, col) : usual[col];
    // Unchanged from what it replaces, or set to nothing (0, No, empty: the game reads no effect there).
    if (same(v, was) || blank(v)) continue;
    const kind = columnKind(table, col);
    const isNumber = kind === 'number' && Number.isFinite(Number(v));
    const shown = kind?.startsWith('ref:') ? asGameType(kind.slice(4), v, ctx) : v;
    const flag = columnWords(table, col)?.box === 'flag';
    // A number is compared by how far it moves from what it replaces (the Musketeer's strength is the Musketman's
    // plus 4), so a small change is not mistaken for a large one of a bigger number.
    const before = Number.isFinite(Number(was)) ? Number(was ?? 0) : 0;
    const label = columnLabel(table, col);
    const value = isNumber ? String(v) : (typeof shown === 'string' ? ownTypeName(shown, ctx) : undefined) ?? valueWords(table, col, shown);
    out.push({
      kind: `column:${col}`,
      targets: [isNumber ? '' : `=${String(shown)}`],
      numbers: isNumber && !flag ? [Number(v) - before] : [],
      scope,
      gives: givesPromotion(table, col) && typeof shown === 'string' ? shown : undefined,
      weak: isNumber && !flag && before !== 0,
      words: flag ? label : `${label} ${value}`,
      ...(flag ? {} : { label, value }),
      table,
      column: col,
    });
  }
  for (const spec of effectLists(area)) {
    const plainRows = plain?.rows(spec.table) ?? [];
    const rows = view.rows(spec.table).filter((row) => !plainRows.some((p) => spec.columns.every((c) => same(p[c.column], row[c.column]))));
    const names = spec.columns.filter((c) => c.kind !== 'number' && c.kind !== 'percent');
    const nameOf = (row: ChildRow, c: (typeof spec.columns)[number]) => String(asGameType(c.refTable, row[c.column], ctx) ?? '');
    const target = (row: ChildRow) => names.map((c) => `${c.column}=${nameOf(row, c)}`).join('|');
    // Rows that differ only in one name column are one effect: the column that makes the fewest groups.
    let groups = rows.map((r) => [r]);
    if (names.length >= 2) {
      for (const free of names) {
        const byRest = new Map<string, ChildRow[]>();
        for (const r of rows) {
          const key = spec.columns.filter((c) => c !== free).map((c) => String(r[c.column] ?? '')).join('\u0000');
          (byRest.get(key) ?? byRest.set(key, []).get(key)!).push(r);
        }
        if (byRest.size < groups.length) groups = [...byRest.values()];
      }
    }
    const promotion = spec.columns.find((c) => c.refTable === 'UnitPromotions');
    for (const group of groups) {
      const row = group[0]!;
      // A row's words from its spec; this mod's own item by its name; a game name a spec's choices lack (the Statue of Liberty's unemployed citizen) in words.
      const words = describeChildRow(spec, row, (type) => ownTypeName(type, ctx) ?? OTHER_LABELS.get(type)).replace(/\b[A-Z]+_[A-Z0-9_]+\b/g, (code) => ownTypeName(code, ctx) ?? OTHER_LABELS.get(code) ?? gameTypeLabel(code));
      out.push({
        kind: `list:${listKind(spec.table)}`,
        targets: group.map(target),
        numbers: spec.columns.filter((c) => c.kind === 'number' || c.kind === 'percent').map((c) => Number(row[c.column] ?? 0)),
        scope,
        gives: promotion ? nameOf(row, promotion) || undefined : undefined,
        weak: false,
        words: group.length > 1 ? `${words}, and ${group.length - 1} more like it` : words,
        table: spec.table,
      });
    }
  }
  return out;
}

/** The keys an effect is known by: its promotion, else its kind with each thing it names. */
const effectKeys = (e: Effect) => (e.gives ? [`gives\u0000${e.gives}`] : e.targets.map((t) => `${e.kind}\u0000${t}`));

/** How many game items have an effect of each key. */
let commonness: Map<string, number> | undefined;
function howCommon(e: Effect): number {
  if (!commonness) {
    commonness = new Map();
    for (const u of allGameUniques()) for (const key of new Set(u.effects.flatMap(effectKeys))) commonness.set(key, (commonness.get(key) ?? 0) + 1);
  }
  return Math.max(0, ...effectKeys(e).map((k) => commonness!.get(k) ?? 0));
}

/**
 * How many game items have an effect alike to this one (itself included): 1 makes it distinctive, the one item's own
 * (+3 Food on an improvement is the Polder's; +1 Food is the Terrace Farm's and the Kasbah's).
 */
const likeCounts = new WeakMap<Effect, number>();
function howManyAlike(e: Effect): number {
  let n = likeCounts.get(e);
  if (n === undefined) {
    n = [...allGameUniques(), ...ordinaryImprovements()].filter((u) => u.effects.some((x) => alike(x, e))).length;
    likeCounts.set(e, n);
  }
  return n;
}
/**
 * The game's own improvements no one civilization has (the Farm, the Mine), read the same way: a unique improvement's
 * effect one of them has (+1 Production, like the Mine's) is no one's own. Only for likeness: they are not compared.
 */
let ordinary: GameUnique[] | undefined;
function ordinaryImprovements(): GameUnique[] {
  if (ordinary) return ordinary;
  const ctx: ItemViewContext = { project: undefined, prefix: '' };
  ordinary = DB_IMPROVEMENTS.filter((i) => baseRow('Improvements', i.type) && !baseRow('Improvements', i.type)?.SpecificCivRequired).map((i) => ({
    type: i.type,
    area: 'improvement' as const,
    name: i.label,
    words: i.label,
    effects: signature(gameRowView('improvement', i.type, ctx), 'Improvements', 'improvement', undefined, '', ctx),
  }));
  return ordinary;
}
/** More than weak evidence and the one game item's own. */
const distinctive = (theirs: Effect) => !theirs.weak && howManyAlike(theirs) === 1;

/** Whether two effects are alike (see {@link LOOK_ALIKE}). */
function alike(a: Effect, b: Effect): boolean {
  if (a.gives || b.gives) return a.gives === b.gives;
  if (a.kind !== b.kind || a.numbers.length !== b.numbers.length || !a.targets.some((t) => b.targets.includes(t))) return false;
  const scoped = !!a.column || howCommon(b) >= LOOK_ALIKE.common;
  if (scoped && a.scope !== b.scope) return false;
  return a.numbers.every((x, i) => {
    const y = b.numbers[i]!;
    if (Math.sign(x) !== Math.sign(y)) return false;
    return Math.abs(x - y) <= LOOK_ALIKE.tolerance * Math.max(Math.abs(x), Math.abs(y));
  });
}

/** A class's plain unit or building: the one of its class that is no civilization's unique. */
const plainUnit = (type: string) => DB_UNITS.find((u) => u.type === type)?.replaces ?? type;
const plainBuilding = (type: string) => DB_BUILDINGS.find((b) => b.type === type)?.replaces ?? type;
const civOfTrait = new Map(DB_TRAITS.map((t) => [t.type, t.civ]));

/** Every game unique, wonder and belief, with its effects, worked out once (the game's rows alone, none of this mod's changes). */
let gameUniques: GameUnique[] | undefined;
function allGameUniques(): GameUnique[] {
  if (gameUniques) return gameUniques;
  const ctx: ItemViewContext = { project: undefined, prefix: '' };
  const out: GameUnique[] = [];
  for (const u of DB_UNITS) {
    if (!u.uniqueToCiv || !u.replaces) continue;
    const view = gameRowView('unit', u.type, ctx);
    out.push({ type: u.type, area: 'unit', name: `the ${u.label}`, words: `${possessive(civShortLabel(u.uniqueToCiv))} ${u.label}`, effects: signature(view, 'Units', 'unit', gameRowView('unit', u.replaces, ctx), u.replaces, ctx) });
  }
  for (const b of DB_BUILDINGS) {
    if (b.kind !== 'building') {
      out.push({ type: b.type, area: 'wonder', name: b.label, words: `the ${b.kind === 'worldWonder' ? 'world' : 'national'} wonder ${b.label}`, effects: signature(gameRowView('building', b.type, ctx), 'Buildings', 'building', undefined, '', ctx) });
      continue;
    }
    if (!b.uniqueToCiv || !b.replaces) continue;
    const view = gameRowView('building', b.type, ctx);
    out.push({ type: b.type, area: 'building', name: `the ${b.label}`, words: `${possessive(civShortLabel(b.uniqueToCiv))} ${b.label}`, effects: signature(view, 'Buildings', 'building', gameRowView('building', b.replaces, ctx), b.replaces, ctx) });
  }
  for (const i of DB_IMPROVEMENTS) {
    const row = baseRow('Improvements', i.type);
    const civ = row?.SpecificCivRequired ? row.CivilizationType : undefined;
    if (typeof civ !== 'string' || !civ) continue;
    out.push({ type: i.type, area: 'improvement', name: `the ${i.label}`, words: `${possessive(civShortLabel(civ))} ${i.label}`, effects: signature(gameRowView('improvement', i.type, ctx), 'Improvements', 'improvement', undefined, '', ctx) });
  }
  for (const t of DB_TRAITS) {
    const civ = civOfTrait.get(t.type);
    if (!civ) continue;
    out.push({ type: t.type, area: 'trait', name: `${possessive(civShortLabel(civ))} ability`, words: `${possessive(civShortLabel(civ))} ability (${t.label})`, effects: signature(gameRowView('trait', t.type, ctx), 'Traits', 'trait', undefined, '', ctx) });
  }
  for (const b of DB_BELIEFS) {
    const what = b.category === 'pantheon' ? 'the pantheon' : 'the belief';
    out.push({ type: b.type, area: 'belief', name: b.label, words: `${what} ${b.label}`, effects: signature(gameRowView('belief', b.type, ctx), 'Beliefs', 'belief', undefined, '', ctx) });
  }
  gameUniques = out.filter((u) => u.effects.length > 0);
  return gameUniques;
}

/** The game items the check compares with, for testing. */
export function gameUniqueSignatures(): readonly { type: string; words: string; area: string; effects: readonly Effect[] }[] {
  return allGameUniques();
}

/** The new design's part to compare: its effects and what it may be compared with. */
interface Design {
  /** The words a message names it by ("its ability", "its unique unit"). */
  words: string;
  /** The game item it is based on (a wonder copied from Himeji Castle), if any: matching it is not a look-alike of another. */
  base?: string | undefined;
  /** Where its boxes are: the area whose lists and the table whose columns it has, for the tab a message names. */
  area: TweakTarget;
  table: string;
  effects: Effect[];
  /** Which kinds of game item it is compared with. */
  against: readonly UniqueArea[];
  /** The box of an effect, for "Go to". */
  fieldOf: (e: Effect) => string;
}

function designsOf(c: ModComponent, view: ItemView, ctx: ItemViewContext): Design[] {
  // An ability is compared with abilities, beliefs and wonders: a pantheon's or a wonder's effect given as an ability is still theirs.
  if (isNew(c, 'civilization')) {
    return [{ words: 'its ability', area: 'trait', table: 'Traits', effects: signature(view, 'Traits', 'trait', undefined, '', ctx), against: ['trait', 'belief', 'wonder'], fieldOf: (e) => (e.column ? view.fieldOf(e.column, 'Traits') : view.fieldOfList(e.table)) }];
  }
  const fieldOf = (e: Effect) => (e.column ? view.fieldOf(e.column) : view.fieldOfList(e.table));
  if (isNew(c, 'unit') && c.ext.availability.mode === 'unique' && c.row.new) {
    const replaced = plainUnit(c.row.new);
    return [{ words: 'its unique unit', base: c.row.new, area: 'unit', table: 'Units', effects: signature(view, 'Units', 'unit', gameRowView('unit', replaced, ctx), replaced, ctx), against: ['unit'], fieldOf }];
  }
  if (isNew(c, 'building') && c.row.new) {
    const mode = c.ext.availability.mode;
    if (mode === 'unique') {
      const replaced = plainBuilding(c.row.new);
      return [{ words: 'its unique building', base: c.row.new, area: 'building', table: 'Buildings', effects: signature(view, 'Buildings', 'building', gameRowView('building', replaced, ctx), replaced, ctx), against: ['building', 'belief', 'wonder'], fieldOf }];
    }
    if (mode === 'wonder' || mode === 'national') {
      return [{ words: 'the wonder', base: c.row.new, area: 'building', table: 'Buildings', effects: signature(view, 'Buildings', 'building', undefined, '', ctx), against: ['wonder', 'trait', 'belief'], fieldOf }];
    }
  }
  // A new improvement, unique or for everyone, against the civilizations' own improvements.
  if (isNew(c, 'improvement')) {
    return [{ words: 'the improvement', base: c.row.new ?? undefined, area: 'improvement', table: 'Improvements', effects: signature(view, 'Improvements', 'improvement', undefined, '', ctx), against: ['improvement'], fieldOf }];
  }
  return [];
}

/** How a new design compares with one game item: the item's effects it has, matched to its own. */
function compareWith(effects: readonly Effect[], unique: { effects: readonly Effect[] }): { matched: { theirs: Effect; ours: Effect }[]; share: number } {
  const matched: { theirs: Effect; ours: Effect }[] = [];
  const used = new Set<Effect>();
  for (const theirs of unique.effects) {
    const ours = effects.find((e) => !used.has(e) && alike(e, theirs));
    if (ours) {
      used.add(ours);
      matched.push({ theirs, ours });
    }
  }
  return { matched, share: unique.effects.length ? matched.length / unique.effects.length : 0 };
}

/** An effect of ours beside the game item's: "Combat strength 12 (the Hoplite: 13)"; one side only when they read the same. */
function bothSides(m: { theirs: Effect; ours: Effect }, u: GameUnique): string {
  if (m.ours.words === m.theirs.words) return m.ours.words;
  if (m.ours.label && m.ours.label === m.theirs.label) return `${m.ours.label} ${m.ours.value} (${u.name}: ${m.theirs.value})`;
  return `${m.ours.words} (${u.name}: ${m.theirs.words})`;
}

/** The editor tabs that hold some effects of a new item, in words ("Gives", "Basics"): a column's by its group, a list's by its place. */
function tabsOf(d: Design, effects: readonly Effect[]): string[] {
  const fields = TABLE_FIELDS[d.table];
  const tabs = fields?.tabs ?? [];
  const label = (id: string | undefined) => tabs.find((t) => t.id === id)?.label;
  const out: string[] = [];
  for (const e of effects) {
    const id = e.column ? fields?.groups.find((g) => columnGroupColumns([g]).includes(e.column!))?.tab : listPlace(d.area, 'new', e.table)?.tab;
    // A featured box (a unit's strength, its cost) is on the first tab.
    const words = label(id) ?? tabs[0]?.label;
    if (words && !out.includes(words)) out.push(words);
  }
  return out;
}

/** A design close to a game item, or sharing an effect only one game item has; see {@link LOOK_ALIKE}. */
function lookAlikeIssues(c: ModComponent, ctx: ItemViewContext): ValidationIssue[] {
  const designs = designsOf(c, itemView(c, ctx), ctx);
  const out: ValidationIssue[] = [];
  for (const d of designs) {
    if (d.effects.length === 0) continue;
    const candidates = allGameUniques().filter((u) => d.against.includes(u.area));
    const close = candidates
      .map((u) => ({ u, ...compareWith(d.effects, u) }))
      // One match must be distinctive; weak evidence alone (a stronger Spearman) flags only a design of that one effect
      // that is all the game item is.
      .filter((m) => m.matched.length > 0 && m.share >= LOOK_ALIKE.share && m.matched.length / d.effects.length >= LOOK_ALIKE.ownShare && (m.matched.some((x) => !x.ours.weak && distinctive(x.theirs)) || (d.effects.length === 1 && m.share === 1)))
      .sort((a, b) => b.share - a.share || b.matched.length - a.matched.length);
    const best = close[0];
    // An effect only one game item has, more than weak evidence, whatever else either has.
    const shared: { u: GameUnique; m: { theirs: Effect; ours: Effect } }[] = [];
    for (const u of candidates) {
      // Its own base and the item it is close to are said once, in the first sentence.
      if ((best && u === best.u) || u.type === d.base) continue;
      for (const theirs of u.effects) {
        if (!distinctive(theirs)) continue;
        const ours = d.effects.find((e) => !e.weak && alike(e, theirs));
        if (ours && !shared.some((s) => s.m.ours === ours)) shared.push({ u, m: { theirs, ours } });
      }
    }
    if (!best && shared.length === 0) continue;
    const parts: string[] = [];
    // Close to its own base (a wonder still Himeji Castle's, an improvement still the Terrace Farm's): what it is, not a look-alike.
    const ofBase = !!best && best.u.type === d.base;
    // A unique that changes nothing at all is told so already (validateReadiness.ts, "still exactly the same").
    if (ofBase && shared.length === 0 && (isNew(c, 'unit') || isNew(c, 'building')) && c.ext.availability.mode === 'unique' && changesNothing(c)) continue;
    if (best && ofBase) {
      const of = best.u.effects.length;
      const n = best.matched.length;
      const tabs = tabsOf(d, best.matched.map((m) => m.ours));
      const where = tabs.length > 0 ? ` on the ${andList(tabs)} tab${tabs.length > 1 ? 's' : ''}` : '';
      parts.push(
        `it still has ${n === of ? `all of ${possessive(best.u.name)} effects` : `${n} of ${possessive(best.u.name)} ${of} effects`} (${best.matched.map((m) => m.ours.words).join('; ')}), ` +
          `so in a game it plays ${n === of ? 'as a second' : 'much like a second'} ${best.u.name.replace(/^the /, '')}. Change them${where} to make it your own.`
      );
    } else if (best) {
      const of = best.u.effects.length;
      const how = best.matched.length === of ? (of === 1 ? 'what that one has' : `all ${of} things that one has`) : `${best.matched.length} of the ${of} things that one has`;
      parts.push(`${d.words} is close to ${best.u.words}: it has ${how} (${best.matched.map((m) => bothSides(m, best.u)).join('; ')}).`);
    }
    if (shared.length > 0) {
      const listed = shared.slice(0, 3).map((s) => (s.m.ours.words === s.m.theirs.words ? `${s.m.ours.words}, as ${s.u.words} has` : `${s.m.ours.words}, as ${s.u.words} has (${s.m.theirs.words})`));
      const more = shared.length > 3 ? `, and ${shared.length - 3} more` : '';
      parts.push(`${best ? 'It also shares' : `${d.words} shares`} what only one of the game’s own has: ${listed.join('; ')}${more}.`);
    }
    // Go to: the first distinctive match, else the first more than weak evidence.
    const first = best ? (best.matched.find((m) => !m.ours.weak && distinctive(m.theirs)) ?? best.matched.find((m) => !m.ours.weak) ?? best.matched[0]!).ours : shared[0]!.m.ours;
    // A problem about a list names it as the screen does ("Tile yields: …"), as every list's problems do.
    const listSpec = first.column ? undefined : childTableSpec(first.table);
    const list = listSpec ? `${listWords(c, listSpec).label}: ` : '';
    out.push({
      severity: 'warning',
      componentId: c.id,
      field: d.fieldOf(first),
      message: ofBase && shared.length === 0
        ? `${quotedName(c.name)}: ${list}${parts.join(' ')}`
        : `${quotedName(c.name)}: ${list}${parts.join(' ')} Players may see it as a copy. Change a value or add something of its own if you want it to stand apart; keep it if the likeness is meant.`,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Upgrades that change kind.

/**
 * A unit's family by its combat type: gunpowder units carry on the melee line and armour the mounted one (the game's
 * own lines: the Longswordsman to the Musketman, the Cavalry to the Landship); every other combat type is a family of
 * its own. With the domain, this is a unit's kind.
 */
const FAMILY: Readonly<Record<string, string>> = { UNITCOMBAT_GUN: 'UNITCOMBAT_MELEE', UNITCOMBAT_ARMOR: 'UNITCOMBAT_MOUNTED' };
/** A combat type's name for one unit ("Archers" → "archer"): the catalogue's labels are plural where a word has a plural. */
const COMBAT_WORDS = new Map(DB_UNIT_COMBATS.map((u) => [u.type, u.label.toLowerCase().replace(/s$/, '')]));

/** A unit's kind, as the game's data gives it: its combat type (by family) and its domain. */
function kindOfUnit(view: ItemView): { combat: string; family: string; domain: string } {
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  const combat = s(view.get('CombatClass'));
  return { combat, family: FAMILY[combat] ?? combat, domain: s(view.get('Domain')) };
}

/** "a melee unit", "an archer unit", "a sea unit". */
function kindWords(k: { combat: string; domain: string }): string {
  const combat = COMBAT_WORDS.get(k.combat);
  const word = combat ?? humanizeType(k.domain, 'DOMAIN_').toLowerCase();
  return `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word} unit`;
}

/**
 * A new unique unit that upgrades, as the unit it is based on does, into a unit of another kind: another family of
 * combat type, or another domain (the Pikeman, a melee unit, upgrades to the Lancer, a mounted unit). Of several
 * upgrade rows the game uses the first class in its order (CvUnit.cpp 9025-9034), so that one is judged. Its own upgrade
 * set here clears it: that is a choice.
 */
function upgradeKindIssues(c: ModComponent, ctx: ItemViewContext): ValidationIssue[] {
  if (!isNew(c, 'unit') || c.ext.availability.mode !== 'unique' || !c.ext.availability.civilizationComponentId || !c.row.new) return [];
  const civId = c.ext.availability.civilizationComponentId;
  const view = itemView(c, ctx);
  if (view.editsList('Unit_ClassUpgrades')) return [];
  const cls = firstUpgrade(view, view);
  const type = cls && civilizationUnits(view).find((x) => x.id === civId)?.unitOf(cls);
  const next = type ? viewOfType('Units', type, ctx) : undefined;
  if (!cls || !next) return [];
  const ours = kindOfUnit(view);
  const theirs = kindOfUnit(next);
  if (ours.domain === theirs.domain && ours.family === theirs.family) return [];
  const spec = childTableSpec('Unit_ClassUpgrades');
  // The unit it is based on, by name: this mod's own, or the game's (a copy of the Hoplite is named so, not the Spearman).
  const basedOn = viewOfType('Units', c.row.new, ctx)?.component?.name || DB_UNITS.find((u) => u.type === c.row.new)?.label || humanizeType(c.row.new, 'UNIT_');
  const nextName = next.component?.name || DB_UNITS.find((u) => u.type === next.ownType)?.label || humanizeType(cls, 'UNITCLASS_');
  const box = spec ? listWords(c, spec).label : 'Upgrades to';
  return [
    {
      severity: 'warning',
      componentId: c.id,
      field: view.fieldOfList('Unit_ClassUpgrades'),
      message:
        `${quotedName(c.name)}: ${box}: it is ${kindWords(ours)}, but it upgrades, as ${withThe(basedOn)} does, to ${withThe(nextName)}, ${kindWords(theirs)}. ` +
        `So when it is upgraded it becomes a different kind of unit. If that is not what you want, choose what it upgrades to here.`,
    },
  ];
}

/** Both checks, for a new item (see the file's head). */
export function lookAlikeAndUpgradeIssues(c: ModComponent, ctx: ItemViewContext): ValidationIssue[] {
  return [...lookAlikeIssues(c, ctx), ...upgradeKindIssues(c, ctx)];
}
