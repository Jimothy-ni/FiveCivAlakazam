/**
 * What a city-state does in the game, in words, and the traps of its settings: one place for the validation of a new city-state and
 * of a change to a game one, the editor's notes and the "What this mod does"
 * line. Every claim is from docs/reference/game-code/city-states.md (read in
 * the game's code, not run in a game). Pure data and functions, browser-safe.
 */

import type { ChildRow, CityStateComponent, ModProject, TweakComponent } from '../types';
import { changeText, changeTextColumn } from './areas';
import { comparableName, componentTypeName } from '../ids';
import { DB_CITY_STATES, DB_CIVILIZATIONS } from './civ5db.generated';
import { BASE_TYPES } from './baseData.generated';
import { baseChildRows, baseRow } from './baseRows';
import { changesTo as changesToRow, childTableSpec, gameRowsAfterChanges, resolveStartRow, rowsAfterList } from './childTables';
import { cityNameWords } from './childTables/cityStates';
import { FLAVORS } from './tableFields/choices';
import { CITY_STATE_COLOUR_PREFIX, cityStateKind } from './cityStateKinds';
import {
  FLAVOR_TABLE,
  NAMES_TABLE,
  changesTo,
  cityStateEndValue,
  cityStateValue,
  gameRows,
  isSet,
  kindPriorities,
  ownCityState,
  ownPriorityRows,
  priorities,
  zeroForAll,
} from './cityStateValues';
import { civNames } from './civilizationLists';
import { isNew, textKey } from '../types';
import { quotedName } from '../format';

export { kindPriorities, usualPriorities, zeroForAll } from './cityStateValues';

/** What a new city-state is, said plainly: the editor's intro and "What this mod does" both use it. */
export const CITY_STATE_POOL_WORDS =
  'The game picks which city-states play, at random as far as is known, from all of them: its own 58 and this mod’s. It takes as many as the map size asks for (16 on a standard map), so a new city-state should be in some games, not every one. Not tried in a game yet. 5CAM adds city-states and never removes the game’s own, so it cannot make one appear in every game.';

/** What the game decides for itself each game, which no setting of a city-state changes. */
export const CITY_STATE_RANDOM_WORDS =
  'Its personality (friendly, neutral, hostile or irrational) is picked at random each game and cannot be set. A Militaristic city-state’s unique unit and a Mercantile one’s special luxury are picked at random by the game too.';

const flavorLabel = (type: string) => FLAVORS.options?.find((o) => o.value === type)?.label ?? type;
const kindLabel = (type: unknown) => cityStateKind(type)?.label ?? String(type ?? 'none');

/** The rows of a list one of this mod's city-states ends with: its own city names (starting with its name), or the AI priorities it keeps from its base, after its own edits. */
function ownRows(project: ModProject | undefined, c: CityStateComponent, prefix: string, table: string, seen: Set<string>): ChildRow[] {
  const spec = childTableSpec(table);
  if (table === FLAVOR_TABLE) return ownPriorityRows(project, c, prefix, seen);
  if (!spec || seen.has(c.id)) return [];
  seen.add(c.id);
  return rowsAfterList(spec, undefined, c.lists?.[table] ?? {}, { component: c, project, prefix }).map((r) => resolveStartRow(r, c));
}

/** The rows of a list any city-state ends with: one of this mod's, or a game one after this mod's changes. */
function cityStateRows(project: ModProject | undefined, type: string, prefix: string, table: string, seen = new Set<string>()): ChildRow[] {
  const own = ownCityState(project, type, prefix);
  return own ? ownRows(project, own, prefix, table, seen) : gameRows(project, type, table);
}

const prioritiesWords = (rows: ChildRow[]) => rows.map((r) => `${flavorLabel(String(r.FlavorType))} ${Number(r.Flavor ?? 0)}`).join(', ');
const hasAll = (have: Map<string, number>, want: ChildRow[]) => want.length > 0 && want.every((r) => have.get(String(r.FlavorType)) === Number(r.Flavor));

/** The name part of a city name's game key or words, to compare names the way the game's keys are named (NEW_YORK). */
function nameFragment(nameOrKey: string): string {
  const key = /(?:CITY_NAME|CITYSTATE)_(.+)$/.exec(nameOrKey);
  return key ? key[1]! : comparableName(nameOrKey);
}

/** A game civilization's city names after this mod's changes to it (a change area for civilizations). */
function civCityNames(project: ModProject | undefined, civ: string): string[] {
  const spec = childTableSpec(CIV_NAMES_TABLE);
  const rows = spec ? gameRowsAfterChanges(spec, civ, changesToRow(project, 'civilization', civ)) : (baseChildRows(CIV_NAMES_TABLE, civ) as ChildRow[]);
  return rows.map((r) => String(r.CityName ?? ''));
}
const CIV_NAMES_TABLE = 'Civilization_CityNames';

/** Who else has a city named like `name`: the game's civilizations and city-states, and this mod's civilizations and other city-states. */
export function cityNameClashes(project: ModProject | undefined, name: string, prefix: string, self: { id?: string; gameType?: string }): string[] {
  const frag = nameFragment(name);
  if (!frag) return [];
  const out: string[] = [];
  for (const civ of DB_CIVILIZATIONS) if (civCityNames(project, civ.type).some((n) => nameFragment(n) === frag)) out.push(`the game’s ${civ.label}`);
  for (const cs of DB_CITY_STATES) {
    if (cs.type === self.gameType) continue;
    if (cityStateRows(project, cs.type, prefix, NAMES_TABLE).some((r) => nameFragment(cityNameOf(project, cs.type, String(r.CityName ?? ''))) === frag)) out.push(`the game’s city-state ${cs.label}`);
  }
  for (const c of project?.components ?? []) {
    if (c.id === self.id) continue;
    if (isNew(c, 'civilization') && civNames(c, 'Civilization_CityNames').some((n) => comparableName(n) === frag)) out.push(`this mod’s civilization ${quotedName(c.name)}`);
    if (isNew(c, 'cityState') && cityStateRows(project, componentTypeName('cityState', c, prefix), prefix, NAMES_TABLE).some((r) => comparableName(String(r.CityName ?? '')) === frag)) {
      out.push(`this mod’s city-state ${quotedName(c.name)}`);
    }
  }
  return out;
}

/** A game city-state's city name as it ends up: its name key reads as the new name when this mod renames it. */
function cityNameOf(project: ModProject | undefined, type: string, value: string): string {
  const key = DB_CITY_STATES.find((c) => c.type === type)?.nameKey;
  if (value !== key) return value;
  const rename = changesTo(project, type).map((t) => changeText(t, 'name').trim()).filter(Boolean).pop();
  return rename ?? value;
}

/** One problem of {@link cityStateChecks}. */
interface CityStateCheck {
  severity: 'error' | 'warning';
  message: string;
  field: string;
}

/**
 * The traps of a city-state's settings (city-states.md C8, C12, Parts 2 and
 * 3), for a new one (`component`) or a change to a game one (`change`).
 */
export function cityStateChecks(project: ModProject | undefined, prefix: string, item: { component: CityStateComponent } | { change: TweakComponent }): CityStateCheck[] {
  const out: CityStateCheck[] = [];
  const isNew = 'component' in item;
  const type = isNew ? componentTypeName('cityState', item.component, prefix) : item.change.row.existing;
  if (!type) return out;
  const own = isNew ? item.component.columns : item.change.columns;
  const value = isNew ? cityStateEndValue(project, item.component, prefix) : (column: string) => (isSet(own[column]) ? own[column] : cityStateValue(project, type, prefix)(column));
  // What it starts from: a new one's base (as it ends up), a change's game row.
  const before = isNew ? cityStateValue(project, item.component.row.new, prefix) : (column: string) => baseRow('MinorCivilizations', type)?.[column];

  // Colour: a city-state colour (C8). A missing one is refused by the box's own check.
  const colour = value('DefaultPlayerColor');
  if (typeof colour === 'string' && colour && !colour.startsWith(CITY_STATE_COLOUR_PREFIX) && (BASE_TYPES.PlayerColors ?? []).includes(colour)) {
    out.push({
      severity: 'warning',
      message: 'its colour is a civilization’s, not one made for city-states, so it looks like that civilization on the map. Choose one of the city-state colours.',
      field: 'DefaultPlayerColor',
    });
  }

  // Kind changed while the AI priorities still are the old kind's (Part 3; Part 9: "also update its flavors").
  const kind = value('MinorCivTrait');
  const was = before('MinorCivTrait');
  const rowsOf = (table: string) => (isNew ? ownRows(project, item.component, prefix, table, new Set()) : gameRows(project, type, table, item.change));
  const rows = rowsOf(FLAVOR_TABLE);
  const have = priorities(rows);
  if (cityStateKind(kind) && cityStateKind(was) && kind !== was) {
    const old = kindPriorities(String(was));
    const now = kindPriorities(String(kind));
    if (hasAll(have, old) && !hasAll(have, now)) {
      out.push({
        severity: 'warning',
        message: `it is now ${kindLabel(kind)}, but its goals are still the ${kindLabel(was)} ones (${prioritiesWords(old)}), so its computer player still plays like a ${kindLabel(was)} city-state. The game’s ${kindLabel(kind)} city-states have ${prioritiesWords(now)}: add those under Goals, and remove the ${kindLabel(was)} ones.`,
        field: FLAVOR_TABLE,
      });
    }
  }

  // A goal the game sets to 0 for every city-state, left out: it counts as 5 (Part 3).
  const missing = zeroForAll().filter((f) => !have.has(f));
  if (missing.length > 0) {
    out.push({
      severity: 'warning',
      message:
        rows.length === 0
          ? `it has no goals, so every one counts as 5, ${missing.map(flavorLabel).join(', ')} included, which every city-state of the game has at 0. Add them at 0 under Goals.`
          : `its goals leave out ${missing.map(flavorLabel).join(', ')}, which every city-state of the game has at 0. A goal left out counts as 5, not 0: add ${missing.length === 1 ? 'it' : 'them'} at 0.`,
      field: FLAVOR_TABLE,
    });
  }

  // City names (Part 2): none, or a capital named like another city.
  const names = rowsOf(NAMES_TABLE);
  if (names.length === 0) {
    out.push({
      severity: 'warning',
      message: 'it has no city names, so its capital takes the name of a city from a civilization’s list (for example “Boston”). Add its own name under City names.',
      field: NAMES_TABLE,
    });
  } else {
    const first = String(names[0]!.CityName ?? '');
    const gameKey = DB_CITY_STATES.find((c) => c.type === type)?.nameKey;
    // A change's capital keeps the game's name unless it renames the city-state or adds a first name of its own.
    const capital = isNew ? first : first === gameKey ? changeText(item.change, 'name').trim() : first;
    if (capital) {
      const clashes = cityNameClashes(project, capital, prefix, isNew ? { id: item.component.id } : { id: item.change.id, gameType: type });
      if (clashes.length > 0) {
        out.push({
          severity: 'warning',
          message: `its capital’s name, ${quotedName(capital)}, is also a city name of ${clashes.join(', ')}. When that city exists first, the capital silently takes another name. Choose another name; or, under City names, add the name the capital should have and use “Make it first” on it (“${cityNameWords(first)}” then comes second).`,
          field: isNew ? NAMES_TABLE : first === gameKey ? textKey(changeTextColumn('cityState', 'name')!) : NAMES_TABLE,
        });
      }
    }
  }
  return out;
}

/** "What this mod does" lines for a new city-state: its kind and what that gives, its capital, and that it is in some games only. */
export function cityStateDoesWords(project: ModProject | undefined, c: CityStateComponent, prefix: string): string[] {
  const kind = cityStateKind(cityStateEndValue(project, c, prefix)('MinorCivTrait'));
  const names = ownRows(project, c, prefix, NAMES_TABLE, new Set());
  return [
    ...(kind ? [`${kind.label}: it ${kind.effect}`] : []),
    ...(names.length > 0 ? [`Its capital is named ${quotedName(String(names[0]!.CityName))} unless a city of that name already exists.`] : []),
    `It joins the city-states the game picks from; as far as is known the pick is at random, so it should be in some games, not every one. Not tried in a game yet.`,
  ];
}
