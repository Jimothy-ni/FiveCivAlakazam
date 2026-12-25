/**
 * The game rules of the less known settings the game reads (docs/reference/game-code/other-settings.md, "Settings
 * outside the guided editors"), written once over the item as it ends (./itemRules.ts), for a new item and a change alike.
 * Every rule is read in the game's code or screens; the file and line are with each.
 */

import type { ItemRule, RuleIssue } from './itemRules';
import { columnLabel } from '../schema/tableFields';
import { fieldLabel } from '../schema/fieldLabels';
import { textKey, textOf } from '../types';
import { eraTechSpan, LAST_TREE_ROW } from '../schema/tableFields/technologies';
import { buildingClassOfType, gameRowView, itemView, type ItemView } from '../itemView';
import { otherTechs, type PlacedTech } from '../techSquares';
import { BASE_CHILD, BASE_MAIN } from '../schema/baseRows.generated';
import { DB_BUILDINGS, DB_CIVILIZATIONS } from '../schema/civ5db.generated';
import { uniquesForCivilization } from '../relationships';
import { isYes as on } from '../yes';
import { componentTypeName } from '../ids';
import { andList } from '../format';
import { isNew } from '../types';
import { set } from '../cells';

/** A building in words: this mod's building of that game name, else the game's name for it. */
function buildingWords(type: string, view: ItemView): string {
  const own = (view.project?.components ?? []).find((c) => isNew(c, 'building') && componentTypeName('building', c, view.prefix) === type);
  return own?.name.trim() || DB_BUILDINGS.find((b) => b.type === type)?.label || type;
}

/** The game's default building of each of its building classes: the one of the class that is no civilization's unique. */
let gameDefaults: Map<string, string> | undefined;
function gameDefaultBuildings(ctx: ItemView['context']): Map<string, string> {
  if (gameDefaults) return gameDefaults;
  const uniques = new Set(Object.values(BASE_CHILD.Civilization_BuildingClassOverrides?.rows ?? {}).flatMap((rows) => rows.map((r) => r[1])));
  gameDefaults = new Map();
  for (const type of Object.keys(BASE_MAIN.Buildings?.rows ?? {})) {
    const cls = buildingClassOfType(type, ctx);
    if (cls && !uniques.has(type) && !gameDefaults.has(cls)) gameDefaults.set(cls, type);
  }
  return gameDefaults;
}

/**
 * Every civilization a game can have, game and mod, with its building of a class as getCivilizationBuildings gives it
 * (CvPlayer.cpp 7030-7039): its own unique for the class (null when its override names none, as the city-states' and
 * the barbarians' wonders do), else the class's default building (this mod's for a class of its own, else the game's).
 */
export function civilizationBuildings(view: ItemView): { civ: string; name: string; buildingOf: (cls: string) => string | null | undefined; unique: (cls: string) => boolean }[] {
  const ctx = view.context;
  const project = view.project;
  const defaults = new Map(gameDefaultBuildings(ctx));
  for (const c of project?.components ?? []) {
    if (isNew(c, 'building') && c.ext.availability.mode !== 'unique') defaults.set(componentTypeName('buildingClass', c, view.prefix), componentTypeName('building', c, view.prefix));
  }
  const civ = (type: string, name: string, overrides: Map<string, string | null>) => ({
    civ: type, name,
    buildingOf: (cls: string) => (overrides.has(cls) ? overrides.get(cls) : defaults.get(cls)),
    unique: (cls: string) => overrides.has(cls),
  });
  const out = [];
  for (const type of Object.keys(BASE_MAIN.Civilizations?.rows ?? {})) {
    const overrides = new Map<string, string | null>();
    for (const r of gameRowView('civilization', type, ctx).rows('Civilization_BuildingClassOverrides')) {
      if (set(r.BuildingClassType)) overrides.set(r.BuildingClassType, set(r.BuildingType) ? r.BuildingType : null);
    }
    out.push(civ(type, DB_CIVILIZATIONS.find((x) => x.type === type)?.label ?? type, overrides));
  }
  for (const c of project?.components ?? []) {
    if (!isNew(c, 'civilization')) continue;
    const overrides = new Map<string, string | null>();
    for (const u of project ? uniquesForCivilization(project, c.id) : []) {
      if (!isNew(u, 'building') || u.ext.availability.mode !== 'unique') continue;
      const type = componentTypeName('building', u, view.prefix);
      const cls = buildingClassOfType(type, ctx);
      if (cls) overrides.set(cls, type);
    }
    out.push(civ(componentTypeName('civilization', c, view.prefix), c.name.trim() || 'your civilization', overrides));
  }
  return out;
}

/** A building's stop as this mod leaves it: this mod's own building, else the game's after this mod's changes. */
function stopOf(type: string, view: ItemView): string | undefined {
  const own = (view.project?.components ?? []).find((c) => isNew(c, 'building') && componentTypeName('building', c, view.prefix) === type);
  const next = (own ? itemView(own, view.context) : gameRowView('building', type, view.context)).get('ReplacementBuildingClass');
  return set(next) ? next : undefined;
}

export const OTHER_SETTINGS_RULES: ItemRule[] = [
  {
    // CvPlayer::canConstruct (CvPlayer.cpp 7029-7039) asks canConstruct again of the civilization's building of the class
    // ReplacementBuildingClass names, with no guard: a class naming itself, or a loop of classes, recurses without end
    // (a stack overflow) once a player passes every earlier check of each building in it (their technologies are known).
    // The loop is followed through the game's buildings as this mod leaves them and this mod's own, once per
    // civilization, through that civilization's building of each class (merging every
    // building of a class called China's Paper Maker stopping at University and Siam's Wat at Library a loop).
    id: 'building.replacementLoop',
    areas: ['building'],
    columns: ['ReplacementBuildingClass'],
    byOwnType: 'its own kind of building is its own',
    check: (view) => {
      const to = view.get('ReplacementBuildingClass');
      const ownClass = view.ownType ? buildingClassOfType(view.ownType, view.context) : undefined;
      if (!set(to) || !ownClass) return [];
      const label = columnLabel('Buildings', 'ReplacementBuildingClass');
      const field = view.fieldOf('ReplacementBuildingClass');
      const how = 'the game’s check whether it can be built asks the same question again without end, and the game crashes once a player has the technologies of';
      if (to === ownClass) {
        return [{ severity: 'error', field, message: `“${label}” names its own kind of building: ${how} it. Choose another kind, or None.` }];
      }
      // The game follows only the player's own building of each class (CvPlayer.cpp 7030-7039,
      // getCivilizationBuildings): the chain is followed once per civilization, game and mod, from this building where it
      // is that civilization's, through its building of each class named (China's Paper Maker for a Library, Siam's Wat
      // for a University). The loop is said for the first civilization that has one, naming the buildings.
      const own = view.ownType!;
      for (const civ of civilizationBuildings(view)) {
        if (civ.buildingOf(ownClass) !== own) continue;
        const path = [own];
        let unique = civ.unique(ownClass);
        for (let cls = to as string | undefined; cls; ) {
          const next = civ.buildingOf(cls);
          if (!next) break;
          if (civ.unique(cls)) unique = true;
          if (next === own) {
            const names = [...path, own].map((type) => buildingWords(type, view));
            const words = names.slice(0, -1).map((n, i) => `${n}${i === 0 ? ' stops' : ''} once ${names[i + 1]} can be built`).join(', ');
            // A loop through a unique building is that civilization's alone: say whose.
            const whose = unique ? ` for ${civ.name}` : '';
            return [{ severity: 'error', field, message: `“${label}” closes a loop${whose} (${words}): ${how} every building in it. Remove one of the stops.` }];
          }
          // A loop further on that does not come back here is said on its own buildings.
          if (path.includes(next)) break;
          path.push(next);
          cls = stopOf(next, view);
        }
      }
      return [];
    },
  },
  {
    // CvCultureClasses.cpp 4687-4701, 4800-4806: the tip is shown only for a building with theming bonuses.
    id: 'building.themingHelpWithoutBonus',
    areas: ['building'],
    texts: ['ThemingBonusHelp'],
    lists: ['Building_ThemingBonuses'],
    check: (view) => {
      const c = view.component;
      if (!c || !textOf(c, 'ThemingBonusHelp').trim() || view.rows('Building_ThemingBonuses').length > 0) return [];
      return [
        {
          severity: 'warning',
          field: textKey('ThemingBonusHelp'),
          message: `“${fieldLabel('building', textKey('ThemingBonusHelp'))?.label ?? 'Theming tip'}” is never shown: the game shows it only for a building with theming bonuses, and this one has none. Add one under “Theming bonuses”, or clear the tip.`,
        },
      ];
    },
  },
  {
    // MapGenerator.lua AddGoodies 671-705, which random maps and ready-made maps with random ruins run (WorldBuilderRandomItems.lua 10,
    // CvWorldBuilderMapLoader.cpp 2121-2133): only improvements that are ruins (Goody) are placed by these numbers.
    id: 'improvement.ruinNumbersWithoutRuin',
    areas: ['improvement'],
    columns: ['TilesPerGoody', 'GoodyRange', 'Goody'],
    check: (view) => {
      const set = ['TilesPerGoody', 'GoodyRange'].filter((c) => view.changed(c) && Number(view.get(c) ?? 0) !== 0);
      if (set.length === 0 || on(view.get('Goody'))) return [];
      return [
        {
          severity: 'warning',
          field: view.fieldOf(set[0]!),
          message: `${set.map((c) => `“${columnLabel('Improvements', c)}”`).join(' and ')} ${set.length > 1 ? 'are' : 'is'} read only for an ancient ruin: maps place only improvements with “${columnLabel('Improvements', 'Goody')}”. Switch that on, or clear ${set.length > 1 ? 'them' : 'it'}.`,
        },
      ];
    },
  },
  {
    // CvUnit.cpp canPromote 8694-8705: a leader's promotion is given only by a unit whose LeaderPromotion names it.
    id: 'promotion.leaderNoUnit',
    areas: ['promotion'],
    columns: ['Leader'],
    byOwnType: 'which unit leads with it names it by its own Type',
    check: (view) => {
      if (!on(view.get('Leader')) || !view.changed('Leader')) return [];
      const own = view.ownType;
      const named = (view.project?.components ?? []).some((c) => c.area === 'unit' && c.columns.LeaderPromotion === own);
      if (named) return [];
      return [
        {
          severity: 'warning',
          field: view.fieldOf('Leader'),
          message: `“${columnLabel('UnitPromotions', 'Leader')}” is on, but no unit of this mod names it under “${columnLabel('Units', 'LeaderPromotion')}”, so no unit can ever get it. Name it on a unit, or switch it off.`,
        },
      ];
    },
  },
  {
    // Where a technology sits on the tree, one rule for a new technology and a game one a change moves or re-links.
    // validate/graph.ts holds no copy of it. Every other technology is
    // read as this mod leaves it: the game's through gameRowView (moved, re-linked), this mod's own by techSquare and
    // techPrereqs, with the game technologies a new one "Leads to" needing it. Checked: the row is on the tree, the
    // square is free, it is right of what it requires and left of what requires it, and in its era's columns. A column
    // or row that is not a whole number of 0 or more is refused by the box's own check, so nothing more is said then.
    id: 'technology.place',
    areas: ['technology'],
    columns: ['GridX', 'GridY', 'Era'],
    lists: ['Technology_PrereqTechs'],
    ext: ['leadsTo'],
    check: (view) => {
      const x = Number(view.get('GridX'));
      const y = Number(view.get('GridY'));
      const whole = (n: number) => Number.isInteger(n) && n >= 0;
      if (!whole(x) || !whole(y)) return [];
      const own = view.ownType;
      const components = view.project?.components ?? [];
      const me = view.component ? components.indexOf(view.component) : -1;
      const out: RuleIssue[] = [];
      const xField = view.fieldOf('GridX');
      const yField = view.fieldOf('GridY');
      if (y > LAST_TREE_ROW) {
        out.push({ severity: 'warning', field: yField, message: `row ${y} is below the last row the tech tree shows (${LAST_TREE_ROW}), so it may be hard to reach on screen. Use a row from 0 to ${LAST_TREE_ROW}.` });
      }
      // Every other technology as this mod leaves it, with the component of this mod that places it (none: the game's).
      const others = otherTechs(view);
      // The square: a game technology's always counts; one this mod places is told on the later of the two.
      const held = others.find((o) => o.x === x && o.y === y && !(o.by && me >= 0 && components.indexOf(o.by) > me));
      if (held) out.push({ severity: 'warning', field: xField, message: `its square in the tree (column ${x}, row ${y}) is taken by ${held.name}, so one box covers the other. Pick another column or row.` });

      // Columns: after everything it requires, before everything that requires it.
      const column = (o: PlacedTech | undefined) => (o && Number.isInteger(o.x) ? o.x : undefined);
      const before = view
        .rows('Technology_PrereqTechs')
        .map((r) => String(r.PrereqTech ?? ''))
        .filter((t) => t !== own)
        .flatMap((t) => {
          const o = others.find((g) => g.type === t);
          return column(o) === undefined ? [] : [{ name: o!.name, x: o!.x }];
        });
      // What requires it: a game technology through this one's "Leads to" (said at that box), or any other through its own list.
      const ownLeads = new Set(view.component && isNew(view.component, 'technology') ? (view.component.ext.leadsTo ?? []) : []);
      const after = own
        ? others.filter((o) => o.needs.includes(own) && column(o) !== undefined).map((o) => ({ name: o.name, x: o.x, field: ownLeads.has(o.type) ? 'ext.leadsTo' : xField }))
        : [];
      const last = before.reduce<(typeof before)[number] | undefined>((m, b) => (!m || b.x > m.x ? b : m), undefined);
      const first = after.reduce<(typeof after)[number] | undefined>((m, a) => (!m || a.x < m.x ? a : m), undefined);
      // In a loop of prerequisites (said by the loop rule, validate/graph.ts) no column can ever fit: the loop is the
      // thing to fix, so nothing is said of columns ("requires Philosophy and Philosophy
      // requires it ... Philosophy is not to the right of Philosophy").
      const needsOf = new Map(others.map((o) => [o.type, o.needs]));
      const inLoop = (() => {
        if (!own) return false;
        const seen = new Set<string>();
        const queue = view.rows('Technology_PrereqTechs').map((r) => String(r.PrereqTech ?? ''));
        while (queue.length > 0) {
          const t = queue.shift()!;
          if (t === own) return true;
          if (seen.has(t)) continue;
          seen.add(t);
          queue.push(...(needsOf.get(t) ?? []));
        }
        return false;
      })();
      if (inLoop || (last && first && last.name === first.name)) {
        // Nothing of columns.
      } else if (last && first && first.x - last.x < 2) {
        // No column satisfies both: one plain message instead of two that contradict each other.
        out.push({
          severity: 'warning',
          field: xField,
          message:
            `no column fits it. It requires ${last.name} (column ${last.x}) and ${first.name} (column ${first.x}) requires it, and a technology must sit to the right of what it requires and to the left of what requires it. ` +
            (first.x - last.x === 1
              ? 'Those two are in neighbouring columns, so there is no column between them. '
              : `${first.name} is not to the right of ${last.name}, so there is no column between them. `) +
            'Choose a pair with a column between them: require a technology further left, or lead to one further right.',
        });
      } else {
        // One message for every technology on the wrong side, per box (a move named four
        // technologies that require it in four messages).
        const columns = (xs: number[]) => (new Set(xs).size === 1 ? `column ${xs[0]}` : `columns ${andList(xs.map(String))}`);
        const wrongBefore = before.filter((b) => b.x >= x);
        if (wrongBefore.length === 1) {
          const b = wrongBefore[0]!;
          out.push({ severity: 'warning', field: xField, message: `${b.name}, which it requires, is in column ${b.x}, not to the left of this one (column ${x}), so the tree draws the line backwards. Move it to a column after ${b.x}.` });
        } else if (wrongBefore.length > 1) {
          const right = Math.max(...wrongBefore.map((b) => b.x));
          out.push({ severity: 'warning', field: xField, message: `${andList(wrongBefore.map((b) => b.name))}, which it requires, are in ${columns(wrongBefore.map((b) => b.x))}, not to the left of this one (column ${x}), so the tree draws their lines backwards. Move it to a column after ${right}.` });
        }
        for (const field of [...new Set(after.map((a) => a.field))]) {
          const wrong = after.filter((a) => a.field === field && a.x <= x);
          if (wrong.length === 1) {
            const a = wrong[0]!;
            out.push({ severity: 'warning', field, message: `${a.name} is in column ${a.x}, not to the right of this one (column ${x}), though it requires this one, so the tree draws the line backwards. Move this technology to a column before ${a.x}.` });
          } else if (wrong.length > 1) {
            const left = Math.min(...wrong.map((a) => a.x));
            out.push({ severity: 'warning', field, message: `${andList(wrong.map((a) => a.name))} require this one, but are in ${columns(wrong.map((a) => a.x))}, not to the right of this one (column ${x}), so the tree draws their lines backwards. Move this technology to a column before ${left}.` });
          }
        }
      }

      // Its era's columns (a base era's; an era this mod adds has none to keep to).
      const era = String(view.get('Era') ?? '');
      const span = eraTechSpan(era);
      if (span && (x < span.minX || x > span.maxX)) {
        out.push({
          severity: 'warning',
          field: xField,
          message: `it is in the ${span.label} era but column ${x}; that era’s technologies use columns ${span.minX} to ${span.maxX}, so the tree shows it under another era. ${view.mode === 'new' ? 'Change its column or its era.' : `Use a column from ${span.minX} to ${span.maxX}.`}`,
        });
      }
      return out;
    },
  },
];
