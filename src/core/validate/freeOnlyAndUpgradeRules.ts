/**
 * A building only given free that still has
 * upkeep or its base's effects, a gold-price change that each one of a building given in many cities adds again, and
 * a unit whose upgrade leads back to itself (its own, kept from its base, or given its base by this mod's change).
 * Written once over the item as it ends (./itemRules.ts). The game code each reads is cited with it.
 */

import { possessive } from '../format';
import type { ItemRule } from './itemRules';
import { gameRowView, inheritedFromChanges, itemView, keptEffects, oncePerPass, ownTypeName, unitClassOfType, viewOfType, ownNamesIn, type ItemView } from '../itemView';
import { named, routesOf } from '../buildingRoutes';
import { columnLabel } from '../schema/tableFields';
import { listWords } from '../schema/listWords';
import { childTableSpec, describeChildRow, sameChildKey } from '../schema/childTables';
import { DB_BUILDINGS, DB_CIVILIZATIONS, DB_POLICIES, DB_UNIT_CLASSES, DB_UNITS } from '../schema/civ5db.generated';
import { BASE_CHILD } from '../schema/baseRows.generated';
import { componentTypeName } from '../ids';
import { uniquesForCivilization } from '../relationships';
import { isNew, isTweak, type ChildRow, type ModComponent } from '../types';
import { set } from '../cells';

/** A game name in words: this mod's item by its name, else the game's name of the unit or building. */
function typeWords(type: string, view: ItemView): string {
  return ownTypeName(type, view.context) ?? DB_UNITS.find((u) => u.type === type)?.label ?? DB_BUILDINGS.find((b) => b.type === type)?.label ?? type;
}

/** Rows in words, a few of them: "Yields: +2 Culture in this city, …". */
function rowsWords(lists: { table: string; rows: ChildRow[] }[], view: ItemView, most = 4): string {
  const lines = lists.flatMap((l) => {
    const spec = childTableSpec(l.table);
    if (!spec) return [];
    // The list's name first, unless the words already start with it ("Upgrades to the Rifleman").
    return l.rows.map((r) => {
      const words = describeChildRow(spec, r, ownNamesIn(view.context));
      const label = view.component ? listWords(view.component, spec).label : spec.label;
      return words.toLowerCase().startsWith(label.toLowerCase()) ? words : `${label}: ${words}`;
    });
  });
  const shown = lines.slice(0, most).join('; ');
  return lines.length > most ? `${shown}; and ${lines.length - most} more` : shown;
}

const freeOnly = (view: ItemView) => {
  const c = view.component;
  return !!c && view.mode === 'new' && isNew(c, 'building') && c.ext.availability.mode === 'freeOnly';
};

/** The ID of a unit class, which the game loops by: the game's own, then this mod's in the order they are written (after every game class). */
function classId(cls: string, view: ItemView): number {
  return GAME_CLASS_IDS.get(cls) ?? ownClassIds(view).get(cls) ?? Number.POSITIVE_INFINITY;
}
const GAME_CLASS_IDS: ReadonlyMap<string, number> = new Map(DB_UNIT_CLASSES.map((c) => [c.type, c.id]));
/** The class a unit upgrades to: of those it names, the one with the lowest ID. */
export const firstUpgrade = (unit: ItemView | undefined, view: ItemView): string | undefined => {
  const classes = (unit?.rows('Unit_ClassUpgrades') ?? []).map((r) => String(r.UnitClassType ?? '')).filter(Boolean);
  return classes.sort((a, b) => classId(a, view) - classId(b, view))[0];
};
/** {@link firstUpgrade} of a unit by its game name, each worked out once per pass: the chains of many units run through the same ones. */
const unitUpgrades = oncePerPass((view): ((type: string) => string | undefined) => {
  const known = new Map<string, string | undefined>();
  return (type) => {
    if (!known.has(type)) known.set(type, firstUpgrade(viewOfType('Units', type, view.context), view));
    return known.get(type);
  };
});
const ownClassIds = oncePerPass((view): ReadonlyMap<string, number> => {
  const out = new Map<string, number>();
  let place = 100000;
  for (const c of view.project?.components ?? []) {
    if (!isNew(c, 'unit') || c.ext.availability.mode === 'unique') continue;
    const cls = componentTypeName('unitClass', c, view.prefix);
    if (!out.has(cls)) out.set(cls, place);
    place++;
  }
  return out;
});

/** A civilization's unit of each class (CvCivilizationInfo::getCivilizationUnits), as this mod leaves it. */
interface CivUnits {
  /** The mod's civilization's id; none for a game civilization. */
  id?: string;
  /** Its game name. */
  civ: string;
  name: string;
  unitOf: (cls: string) => string | null | undefined;
  /** Whether its unit of the class is its own (an override), not the class's default. */
  own: (cls: string) => boolean;
}
/** The unit a class gives a civilization with no unit of its own for it (UnitClasses.DefaultUnit): null for one only some civilization has. */
export const unitClassDefaults = oncePerPass((view): ReadonlyMap<string, string | null> => {
  const defaults = new Map<string, string | null>(DB_UNIT_CLASSES.map((c) => [c.type, c.defaultUnit]));
  for (const c of view.project?.components ?? []) {
    // A unit everyone has is its class's default; one only a civilization has (exclusive) has none (generate/unit.ts).
    if (isNew(c, 'unit') && c.ext.availability.mode !== 'unique') defaults.set(componentTypeName('unitClass', c, view.prefix), c.ext.availability.mode === 'exclusive' ? null : componentTypeName('unit', c, view.prefix));
  }
  return defaults;
});
export const civilizationUnits = oncePerPass((view): readonly CivUnits[] => {
  const ctx = view.context;
  const project = view.project;
  const defaults = unitClassDefaults(view);
  const civ = (type: string, name: string, overrides: Map<string, string | null>): CivUnits => ({
    civ: type,
    name,
    unitOf: (cls) => (overrides.has(cls) ? overrides.get(cls) : defaults.get(cls)),
    own: (cls) => overrides.has(cls),
  });
  const fromRows = (rows: ChildRow[], into: Map<string, string | null>) => {
    for (const r of rows) if (set(r.UnitClassType)) into.set(r.UnitClassType, set(r.UnitType) ? r.UnitType : null);
  };
  const out: CivUnits[] = [];
  for (const g of DB_CIVILIZATIONS) {
    const overrides = new Map<string, string | null>();
    fromRows(gameRowView('civilization', g.type, ctx).rows('Civilization_UnitClassOverrides'), overrides);
    out.push(civ(g.type, g.label, overrides));
  }
  for (const c of project?.components ?? []) {
    if (!isNew(c, 'civilization')) continue;
    const overrides = new Map<string, string | null>();
    fromRows(itemView(c, ctx).rows('Civilization_UnitClassOverrides'), overrides);
    for (const u of project ? uniquesForCivilization(project, c.id) : []) {
      if (!isNew(u, 'unit')) continue;
      const type = componentTypeName('unit', u, view.prefix);
      const cls = u.ext.availability.mode === 'exclusive' ? componentTypeName('unitClass', u, view.prefix) : unitClassOfType(type, ctx);
      if (cls) overrides.set(cls, type);
    }
    out.push({ ...civ(componentTypeName('civilization', c, view.prefix), c.name.trim() || 'your civilization', overrides), id: c.id });
  }
  return out;
});

/** The cities a player is counted with for what each city's building adds (a large empire). */
const CITIES = 12;
/** The game's ideologies: a player follows one of them (PolicyBranchTypes, BNW). */
const IDEOLOGIES = new Set(['POLICY_BRANCH_FREEDOM', 'POLICY_BRANCH_ORDER', 'POLICY_BRANCH_AUTOCRACY']);

interface PricePart {
  name: string;
  pct: number;
  copies: number;
  how: string;
  item: ModComponent | undefined;
}
interface PriceSum {
  /** The lowest sum one player could hold, with {@link CITIES} cities. */
  worst: number;
  /** What does not grow with cities, and what each city adds. */
  fixed: number;
  perCity: number;
  parts: PricePart[];
}

const goldPct = (rows: ChildRow[]) => rows.filter((r) => r.HurryType === 'HURRY_GOLD').reduce((n, r) => n + Number(r.HurryCostModifier ?? 0), 0);
const sums = new WeakMap<object, PriceSum>();

/**
 * The lowest gold-price sum one player could hold with this mod (mod.goldPriceSum): every building and policy with a
 * HURRY_GOLD row, the game's (Big Ben -15, Mercantilism -25; as this mod's changes leave them) and this mod's. A
 * player holds one building of each kind (the most lowering is counted), a wonder once, any other building once per
 * city ({@link CITIES}), one given only free as often as this mod gives it (routesOf); every policy, but of the three
 * ideologies only the most lowering one. Only what lowers the price is counted.
 */
function goldPriceSum(view: ItemView): PriceSum {
  const key = view.context.index ?? view.context;
  const known = sums.get(key);
  if (known) return known;
  const ctx = view.context;
  const project = view.project;
  const comps = project?.components ?? [];
  const parts: (PricePart & { group: string })[] = [];
  // Buildings: the game's with rows, the game's this mod changes, and this mod's.
  const gameBuildings = new Set([...Object.keys(BASE_CHILD.Building_HurryModifiers?.rows ?? {}), ...comps.filter((c) => isTweak(c) && c.area === 'building').map((c) => (c as { row: { existing: string } }).row.existing)]);
  const buildingViews: { v: ItemView; item: ModComponent | undefined }[] = [
    ...[...gameBuildings].filter(Boolean).map((t) => ({ v: gameRowView('building', t, ctx), item: comps.find((c) => isTweak(c) && c.area === 'building' && c.row.existing === t) })),
    ...comps.filter((c) => isNew(c, 'building')).map((c) => ({ v: itemView(c, ctx), item: c as ModComponent })),
  ];
  for (const { v, item } of buildingViews) {
    const pct = goldPct(v.rows('Building_HurryModifiers'));
    if (pct >= 0 || !v.ownType) continue;
    const own = item && isNew(item, 'building') ? item : undefined;
    const mode = own && isNew(own, 'building') ? own.ext.availability.mode : undefined;
    const kind = own ? undefined : DB_BUILDINGS.find((b) => b.type === v.ownType)?.kind;
    let copies = CITIES;
    let how = 'every city that builds it';
    if (mode === 'wonder' || mode === 'national' || kind === 'worldWonder' || kind === 'nationalWonder') {
      copies = 1;
      how = '';
    } else if (mode === 'freeOnly') {
      const routes = routesOf(v).filter((r) => r.where !== 'first');
      copies = routes.some((r) => !r.once) ? CITIES : 1;
      const where = { captured: 'in every city you capture, by', here: 'in the same city, by', every: 'in every city, by', first: '' };
      how = routes.length ? routes.map((r) => `${where[r.where]} ${r.by}`).join('; and ') : 'only given free';
    }
    const name = own ? named(own) : (DB_BUILDINGS.find((b) => b.type === v.ownType)?.label ?? v.ownType);
    parts.push({ name, pct, copies, how, item, group: `b:${String(v.get('BuildingClass') ?? v.ownType)}` });
  }
  // Policies: the game's with rows, the game's this mod changes, and this mod's.
  const gamePolicies = new Set([...Object.keys(BASE_CHILD.Policy_HurryModifiers?.rows ?? {}), ...comps.filter((c) => isTweak(c) && c.area === 'policy').map((c) => (c as { row: { existing: string } }).row.existing)]);
  const policyViews: { v: ItemView; item: ModComponent | undefined }[] = [
    ...[...gamePolicies].filter(Boolean).map((t) => ({ v: gameRowView('policy', t, ctx), item: comps.find((c) => isTweak(c) && c.area === 'policy' && c.row.existing === t) })),
    ...comps.filter((c) => isNew(c, 'policy')).map((c) => ({ v: itemView(c, ctx), item: c as ModComponent })),
  ];
  for (const { v, item } of policyViews) {
    const pct = goldPct(v.rows('Policy_HurryModifiers'));
    if (pct >= 0 || !v.ownType) continue;
    const branch = String(v.get('PolicyBranchType') ?? '');
    const name = item && isNew(item, 'policy') ? named(item) : (DB_POLICIES.find((x) => x.type === v.ownType)?.label ?? v.ownType);
    parts.push({ name, pct, copies: 1, how: 'a policy', item, group: IDEOLOGIES.has(branch) ? `ideology:${branch}` : `p:${v.ownType}` });
  }
  // One per kind of building (and per policy): the most lowering; of the ideologies, the most lowering one.
  const byGroup = new Map<string, (PricePart & { group: string })>();
  for (const x of parts) {
    const best = byGroup.get(x.group);
    if (!best || x.pct * x.copies < best.pct * best.copies) byGroup.set(x.group, x);
  }
  const ideologyTotals = new Map<string, number>();
  for (const x of parts) if (x.group.startsWith('ideology:')) ideologyTotals.set(x.group, (ideologyTotals.get(x.group) ?? 0) + x.pct);
  const bestIdeology = [...ideologyTotals.entries()].sort((a, b) => a[1] - b[1])[0]?.[0];
  const chosen = [...byGroup.values()].filter((x) => !x.group.startsWith('ideology:')).concat(parts.filter((x) => x.group === bestIdeology));
  const fixed = chosen.filter((x) => x.copies === 1).reduce((n, x) => n + x.pct, 0);
  const perCity = chosen.filter((x) => x.copies > 1).reduce((n, x) => n + x.pct, 0);
  const out: PriceSum = { worst: fixed + perCity * CITIES, fixed, perCity, parts: chosen.map((x) => ({ name: x.name, pct: x.pct, copies: x.copies, how: x.how, item: x.item })) };
  sums.set(key, out);
  return out;
}

/** The game's building of ID 0 (Buildings.csv), which an ability can never give (trait.freeBuildingNeverGiven). */
export const BUILDING_ID_0 = 'BUILDING_FLOATING_GARDENS';

export const FREE_ONLY_AND_UPGRADE_RULES: ItemRule[] = [
  {
    // An ability's two free buildings are read by CvPlayerTraits::GetFreeBuilding and GetFreeBuildingOnConquest
    // (CvTraitClasses.cpp 1904-1945), which test the building's ID for truth: the building of ID 0 reads as none. A
    // policy's (CvPlayer::acquireCity, against NO_BUILDING) and a starting building are not read so.
    id: 'trait.freeBuildingNeverGiven',
    areas: ['civilization', 'trait'],
    columns: ['FreeBuilding', 'FreeBuildingOnConquest'],
    check: (view) => {
      const table = view.mode === 'new' ? 'Traits' : view.table;
      if (table !== 'Traits') return [];
      return ['FreeBuilding', 'FreeBuildingOnConquest']
        .filter((column) => view.value(table, column) === BUILDING_ID_0)
        .map((column) => ({
          severity: 'warning' as const,
          field: view.fieldOf(column, table),
          message: `“${columnLabel('Traits', column)}” is the ${typeWords(BUILDING_ID_0, view)}, the one building the game never gives through an ability: it is the first in the game’s list, which the game reads as none. Choose another, or make a new building based on it and choose that.`,
        }));
    },
  },
  {
    // Upkeep: the game charges a building's GoldMaintenance only when it is placed as a built one
    // (CvCityBuildings::SetNumRealBuildingTimed, CvBuildingClasses.cpp 2549-2552): a civilization's starting buildings
    // (Civilization_FreeBuildingClasses, CvCity.cpp 538) and this mod's scripts (an effect during play,
    // generate/gameplay.ts; a building given in a captured city, generate/capture.ts), never when the game gives it free
    // itself (SetNumFreeBuilding, 2747-2773: an ability's, a policy's or another building's free building). Choosing
    // "Only given free" sets the box to 0 (the building editor); a blank keeps its base's, which an older project holds.
    id: 'building.freeOnlyUpkeep',
    areas: ['building'],
    columns: ['GoldMaintenance'],
    byOwnType: 'only an item only given free is told, and its base never is',
    check: (view) => {
      if (!freeOnly(view)) return [];
      const upkeep = Number(view.get('GoldMaintenance') ?? 0);
      if (!(upkeep > 0)) return [];
      const kept = !view.changed('GoldMaintenance') && view.sourceType ? ` (kept from ${typeWords(view.sourceType, view)})` : '';
      const first = routesOf(view).filter((r) => r.where === 'first').map((r) => r.by);
      return [
        {
          severity: 'warning',
          field: view.fieldOf('GoldMaintenance'),
          message: `it is only given free, with an upkeep of ${upkeep} Gold${kept}. The game charges nothing for a building it gives free itself (from a civilization’s ability, a policy or another building), but one among a civilization’s starting buildings${first.length ? ` (as in ${first.join(', ')})` : ''}, or one this mod gives during play or in a captured city, costs ${upkeep} Gold each turn in every city that has it. Type 0 for none.`,
        },
      ];
    },
  },
  {
    // Its base's effects are copied with it (cloneCoverage.ts) and apply in every city it is given to, as a
    // built one's do (CvCity::processBuilding runs for a free building too, CvBuildingClasses.cpp 2760, 2769). Said so a
    // carrier made by hand does not keep them unseen (the bonus button starts with none, factory.ts newFreeBonusBuilding).
    // Kept on purpose, each becomes a row of its own ("Keep them in every city", or a row's Change), and this stops.
    id: 'building.freeOnlyKeepsEffects',
    areas: ['building'],
    byOwnType: 'only an item only given free is told, and its base never is',
    check: (view) => {
      if (!freeOnly(view)) return [];
      const kept = keptEffects(view);
      if (kept.length === 0) return [];
      const base = view.sourceType ? typeWords(view.sourceType, view) : 'the building it is based on';
      return [
        {
          severity: 'warning',
          field: 'row.noCopiedEffects',
          message: `it is only given free, and keeps ${possessive(base)} effects in every city it is given to: ${rowsWords(kept, view)}. If you want only the effects you add, turn on “Start with no copied effects”; if you mean to keep them, press “Keep them in every city” under who can build it.`,
        },
      ];
    },
  },
  {
    // The gold price is the same everywhere a player buys. Every HURRY_GOLD row of a
    // building it holds (each one: CvCity::processBuilding, CvCity.cpp 6157-6166, CvPlayer::processBuilding 8255-8259)
    // and of a policy it has adopted (CvPlayer.cpp 20972) is added to its one sum (changeHurryModifier 18496-18503),
    // and every purchase price is multiplied by (100 + sum)% with no floor (CvCity::GetPurchaseCostFromProduction,
    // CvCity.cpp 4782-4792). Only a price of -1 means "cannot be bought" (CvCity::IsCanPurchase 12246-12291), and
    // buying takes the price from the treasury (CvCity::Purchase 12465-12495): at -100% everything is free, below it
    // buying pays the player. Told on each item of this mod that lowers it (gold price sum, below).
    id: 'mod.goldPriceSum',
    areas: ['building', 'policy'],
    lists: ['Building_HurryModifiers', 'Policy_HurryModifiers'],
    byOwnType: 'the sum is the whole mod’s, said on each item of this mod that lowers it',
    check: (view) => {
      const c = view.component;
      if (!c) return [];
      const sum = goldPriceSum(view);
      const mine = sum.parts.find((x) => x.item?.id === c.id);
      // 12 cities is a stated scenario, not a limit: while each city lowers the price further, the sum keeps falling
      // with more cities, so it is also told where -90% and -100% are reached beyond 12.
      const grows = sum.perCity < 0;
      if (!mine || (sum.worst > -90 && !grows)) return [];
      const table = view.area === 'policy' ? 'Policy_HurryModifiers' : 'Building_HurryModifiers';
      const pc = (n: number) => `${n > 0 ? '+' : ''}${n}%`;
      const parts = sum.parts
        .map((x) => (x.copies > 1 ? `${x.name} ${pc(x.pct)} in each of up to ${x.copies} cities (${x.how})` : `${x.name} ${pc(x.pct)}${x.how ? ` (${x.how})` : ''}`))
        .join('; ');
      // The cities from which the sum is at or below `limit`.
      const citiesFor = (limit: number) => Math.max(1, Math.ceil((-limit - -sum.fixed) / -sum.perCity));
      const at = (limit: number) => (sum.fixed <= limit ? 'with any number of cities' : `from ${citiesFor(limit)} ${citiesFor(limit) === 1 ? 'city' : 'cities'} on`);
      if (sum.worst <= -100) {
        return [
          {
            severity: 'error',
            field: view.fieldOfList(table),
            message: `with this mod one player can cut the price of buying with gold by ${-sum.worst}% (with ${CITIES} cities): ${parts}. The cut reaches 100% ${at(-100)}: then everything is free, and beyond that buying pays the player, so their gold has no limit. Make the numbers smaller.`,
          },
        ];
      }
      if (sum.worst <= -90) {
        return [
          {
            severity: 'warning',
            field: view.fieldOfList(table),
            message: `with this mod one player can cut the price of buying with gold by ${-sum.worst}% (with ${CITIES} cities): ${parts}. The cut reaches 90% ${at(-90)}, where cheap things already cost nothing${grows ? `, and 100% ${at(-100)}, where everything is free, and more cities than that make buying pay the player` : ''}. Make the numbers smaller, or give the change through one building only.`,
          },
        ];
      }
      return [
        {
          severity: 'warning',
          field: view.fieldOfList(table),
          message: `with this mod one player can cut the price of buying with gold by ${-sum.worst}% with ${CITIES} cities: ${parts}. Each further city cuts it more: by 90% ${at(-90)} and by 100% ${at(-100)}, where everything is free. Beyond that buying pays the player, so their gold has no limit. Make the numbers smaller, or give the change through one building only.`,
        },
      ];
    },
  },
  {
    // A unit's upgrade is its civilization's unit of the lowest-ID class its Unit_ClassUpgrades names: the
    // game loops the classes by ID and takes the first flagged (CvUnit::GetUpgradeUnitType, CvUnit.cpp 9017-9039), so
    // each step follows that one class. One that gives the unit itself, or leads back to it, is a loop the game does not
    // refuse: its own check asserts against it (CvCity.cpp 12924, "Trying to upgrade a Unit to itself") and its search
    // of upgrades only stops by counting (CvCity::allUpgradesAvailable, 2155-2158). The chain is followed once per
    // civilization that has the unit, through its own unit of each class (getCivilizationUnits), so a civilization's
    // unique on the way is said by name. A copy keeps its base's upgrades as this mod's changes to that unit leave
    // them (generate/order.ts), so a change that makes the base upgrade into its copy makes the copy upgrade into
    // itself.
    id: 'unit.upgradeLoop',
    areas: ['unit'],
    lists: ['Unit_ClassUpgrades'],
    byOwnType: 'whether an upgrade leads back depends on its own kind of unit',
    check: (view) => {
      const own = view.ownType;
      const ownClass = view.get('Class');
      if (!own || !set(ownClass)) return [];
      const upgradeOf = (type: string): string | undefined => (type === own ? firstUpgrade(view, view) : unitUpgrades(view)(type));
      const first = upgradeOf(own);
      if (!first) return [];
      // Per civilization that has this unit: the loop it closes, and whether a unit of that civilization's own is on it.
      const loops: { path: string[]; civ: string; theirs: boolean }[] = [];
      for (const civ of civilizationUnits(view)) {
        if (civ.unitOf(ownClass) !== own) continue;
        const path: string[] = [];
        let theirs = civ.own(ownClass);
        for (let cls: string | undefined = first, step = 0; cls && step < 200; step++) {
          const next = civ.unitOf(cls);
          if (civ.own(cls)) theirs = true;
          if (!next || path.includes(next)) break;
          if (next === own) {
            loops.push({ path, civ: civ.name, theirs });
            break;
          }
          path.push(next);
          cls = upgradeOf(next);
        }
      }
      // A loop through the classes' own units is every civilization's: said once, with no names; else the
      // civilizations whose own units close the first one found.
      const generic = loops.find((l) => !l.theirs);
      const key = (l: { path: string[] }) => l.path.join(' ');
      const found = generic
        ? { path: generic.path, civs: [] as string[] }
        : loops[0]
          ? { path: loops[0].path, civs: loops.filter((l) => key(l) === key(loops[0]!)).map((l) => l.civ) }
          : undefined;
      if (!found) return [];
      const spec = childTableSpec('Unit_ClassUpgrades');
      const name = typeWords(own, view);
      // Where the first upgrade comes from: its own, its base's, or its base's through another item of this mod.
      const row = { UnitClassType: first };
      const c = view.component;
      const ownRow = (view.ownEdit('Unit_ClassUpgrades')?.added ?? []).some((a) => spec && sameChildKey(spec, a, row));
      const base = view.sourceType && view.mode === 'new' ? typeWords(view.sourceType, view) : undefined;
      const inherited = !ownRow && c && base ? inheritedFromChanges(c, view.context) : undefined;
      const by = inherited?.lists.find((l) => l.table === 'Unit_ClassUpgrades')?.added.find((a) => spec && sameChildKey(spec, a.row, row))?.by;
      const from =
        ownRow || !base
          ? ''
          : by
            ? ` It keeps this upgrade from ${base}, which ${by.map(named).join(', ')} of this mod makes upgrade into it.`
            : ` It keeps this upgrade from ${base}.`;
      const whose = found.civs.length ? ` for ${found.civs.slice(0, 3).join(', ')}${found.civs.length > 3 ? ` and ${found.civs.length - 3} more` : ''}` : '';
      const loop =
        found.path.length === 0
          ? `it upgrades into itself${whose}: a player could pay gold to upgrade it and get the same unit again`
          : `its upgrades lead back to it${whose} (${[name, ...found.path.map((t) => typeWords(t, view)), name].join(' upgrades to ')}): its units could be upgraded round and round, paying gold each time`;
      return [
        {
          severity: 'warning',
          field: view.fieldOfList('Unit_ClassUpgrades'),
          message: `${loop}. The game’s own code treats this as a mistake.${from} Choose another unit or Nothing in “Upgrades to”.`,
        },
      ];
    },
  },
];
