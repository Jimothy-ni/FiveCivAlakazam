/**
 * What a mod sets that a game test speaks of ("about as many tiles as you set", "the look you chose"), in words: the
 * player of the exported list does not have the project open. Read from what brought the test in (gameTests.ts
 * subjects), so a new row of the table needs nothing here; a choice that is no column or list of the item (its
 * languages, how thickly a resource is scattered, what its unit is upgraded to) has its own words below.
 *
 * Browser-safe, no React.
 */

import type { ModComponent, ModProject } from './types';
import { isNew } from './types';
import type { GameTestRow, ModUse, Subject, SubjectPart } from './gameTests';
import { gameRowView, ownNamesIn, withOwnNames, type ItemView, type ItemViewContext } from './itemView';
import { childTableSpec, describeChildKey, rowUnder, sameChildKey } from './schema/childTables';
import { columnLabel } from './schema/tableFields';
import { fieldLabel } from './schema/fieldLabels';
import { CITY_LOOK_COLUMNS, CITY_LOOK_OPTIONS, cityLookOf } from './schema/civ5data';
import { ruleTitleByName, BROWSE_RULES } from './schema/ruleTopics';
import { columnValueWordsIn, quoted } from './generate/shared';
import { gameTypeLabel } from './schema/catalog';
import { andList, plural } from './format';
import { componentTypeName } from './ids';
import { firstUpgrade } from './validate/freeOnlyAndUpgradeRules';
import { DB_UNIT_CLASS_DEFAULTS } from './schema/civ5db.generated';
import { gameSoundtrackWords, leaderThemeWords, musicWords, ownMusicMoods, ownThemeMoods, soundtrackOf } from './civilizationMusic';
import { borrowedLook } from './generate/order';

/** A subject of a test the mod has, and the owners that brought it in. */
export interface Matched {
  subject: Subject;
  owners: ReadonlySet<string>;
}

/** The most things named of one kind; the rest are counted. */
const MOST = 6;
const some = (words: readonly string[], sep = '; ', most = MOST): string =>
  words.length <= most ? words.join(sep) : `${words.slice(0, most).join(sep)}${sep}and ${words.length - most} more`;

/** Lists and columns that are words, or wishes of computer players: nothing to compare in a game. */
const NOT_COMPARED = /_Flavors$|CityNames$|SpyNames$|^Diplomacy_Responses$|ApproachBiases$|UniqueNames$/;
/** Columns 5CAM fills in, or that are a look: nobody picked a number there. */
const NO_CHOICE = /Art|Atlas|Portrait|^Grid[XY]$|^(?:Class|BuildingClass|ResourceUsage)$/;
/** A test that speaks of what its maker picked, without naming the setting. */
const SPEAKS_OF_CHOICES = /\byou (?:set|chose|gave|put|allow(?:ed)?|changed|listed|made)\b|\byour (?:change|settings|mod) (?:says|sets|allows?|gives)\b|\bnumbers?\b.*\bset\b|\bset for it\b/;
/** Columns that say more about another of the same row. */
const WITH: Readonly<Record<string, readonly string[]>> = {
  'Traits.FreeUnit': ['FreeUnitPrereqTech'],
  'Traits.CombatBonusImprovement': ['NearbyImprovementCombatBonus', 'NearbyImprovementBonusRange'],
};

interface Reading {
  project: ModProject;
  use: ModUse;
  ctx: ItemViewContext;
}

/** One column set: "Moves: 3". */
function columnWordsOf(r: Reading, c: ModComponent | undefined, table: string, column: string, value: unknown): string {
  if (table === 'Defines') {
    const scale = BROWSE_RULES.find((x) => x.name === column)?.common?.scale ?? 1;
    return `${ruleTitleByName(column)}: ${typeof value === 'number' ? value / scale : String(value)}`;
  }
  const text = typeof value === 'string' && (c?.texts as Record<string, unknown> | undefined)?.[column] === value;
  return `${columnLabel(table, column)}: ${text ? quoted(value) : columnValueWordsIn(r.project, r.ctx.prefix, table, column, value)}`;
}

/** What an item sets in one list: the rows of its own a test is about, and those it takes out. */
function listWords(r: Reading, view: ItemView, table: string, about: SubjectPart | undefined): string[] {
  const spec = childTableSpec(table);
  const edit = view.ownEdit(table);
  if (!spec || !edit) return [];
  const names = ownNamesIn(r.ctx);
  const column = about?.kind === 'table' ? about.column : undefined;
  const removed = about?.kind === 'table' && about.removed;
  const added = removed ? [] : (edit.added ?? []).filter((row) => !column || (row[column] !== undefined && row[column] !== '')).map((row) => rowUnder(spec, spec.label, row, names));
  // A row taken out, as the item had it; one put back with another value is said above.
  const before = view.before()?.rows(table) ?? [];
  const gone = column && !removed ? [] : (edit.removed ?? [])
    .filter((key) => !(edit.added ?? []).some((row) => sameChildKey(spec, row, key)))
    .map((key) => {
      const was = before.find((row) => sameChildKey(spec, row, key));
      return `removed: ${was ? rowUnder(spec, spec.label, was, names) : describeChildKey(spec, key, names)}`;
    });
  const words = [...added, ...gone].filter(Boolean);
  if (!words.length) return [];
  return [`${spec.label}: ${some(words)}`];
}

/** Everything an item sets that can be compared in a game: its own row's columns, and its lists. */
function ownChoices(r: Reading, c: ModComponent, view: ItemView): string[] {
  const out: string[] = [];
  for (const f of r.use.facts) {
    // A civilization's row is its looks: what a test calls its choices is its unique ability.
    if (f.owner !== c.id || childTableSpec(f.table) || (c.area === 'civilization' ? f.table !== 'Traits' : f.table !== view.table && f.table !== 'Defines')) continue;
    for (const [column, value] of Object.entries(f.values)) {
      if ((c.texts as Record<string, unknown> | undefined)?.[column] || NO_CHOICE.test(column) || value === -1) continue;
      const words = columnWordsOf(r, c, f.table, column, value);
      if (!/: (?:none|no)$/.test(words)) out.push(words);
    }
  }
  for (const table of Object.keys(c.lists ?? {})) if (!NOT_COMPARED.test(table) && (!isNew(c, 'civilization') || table.startsWith('Trait_'))) out.push(...listWords(r, view, table, undefined));
  return out;
}

/** A game name as a player sees it: this mod's own item by its name. */
const nameOfType = (r: Reading, type: unknown): string => {
  const own = withOwnNames(String(type), r.ctx);
  return own === type ? gameTypeLabel(own) : own;
};
const tile = (n: number) => plural(n, 'tile', 'tiles');

/** The ground a resource may lie on: "on Tundra and Snow, only on flat land". */
function groundWords(r: Reading, view: ItemView): string {
  const land = [['Resource_TerrainBooleans', 'TerrainType'], ['Resource_FeatureBooleans', 'FeatureType']]
    .flatMap(([table, column]) => view.rows(table!).map((row) => nameOfType(r, row[column!])));
  const shape = [['Flatlands', 'flat land'], ['Hills', 'hills']].filter(([column]) => Number(view.get(column!) ?? 0)).map(([, words]) => words!);
  return [land.length ? `on ${andList(land)}` : '', shape.length === 1 ? `only on ${shape[0]}` : ''].filter(Boolean).join(', ');
}

/** "about 1 tile for each civilization in the game, on Tundra and Snow". */
function scatterWords(r: Reading, c: ModComponent, view: ItemView): string[] {
  const n = isNew(c, 'resource') ? c.ext.scatterPerCivilization : undefined;
  if (n === undefined) return [];
  const tech = view.get('TechReveal');
  return [
    [`about ${tile(n)} for each civilization in the game`, groundWords(r, view)].filter(Boolean).join(', '),
    ...(typeof tech === 'string' && tech ? [`${nameOfType(r, tech)} shows it`] : []),
  ];
}

/** The unit a unit is upgraded to, what it is learned with, and the resource it takes: without one the button stays grey. */
function upgradeWords(r: Reading, view: ItemView): string[] {
  const name = (type: unknown) => nameOfType(r, type);
  // The game takes one class of those the unit names, and gives the civilization's own unit of it, if it has one.
  const unitClass = firstUpgrade(view, view);
  if (!unitClass) return [];
  const c = view.component;
  const civ = c && isNew(c, 'unit') && c.ext.availability.mode === 'unique' ? c.ext.availability.civilizationComponentId : null;
  const own = r.project.components.find((x) => {
    if (!isNew(x, 'unit')) return false;
    const { availability } = x.ext;
    if (availability.mode !== 'unique') return componentTypeName('unitClass', x, r.ctx.prefix) === unitClass;
    return !!civ && availability.civilizationComponentId === civ && r.use.views.get(x.id)?.get('Class') === unitClass;
  });
  const type = own ? undefined : DB_UNIT_CLASS_DEFAULTS[unitClass];
  const next = own ? r.use.views.get(own.id)! : type ? gameRowView('unit', type, r.ctx) : undefined;
  if (!next) return [];
  const tech = next.get('PrereqTech');
  const needs = next.rows('Unit_ResourceQuantityRequirements').map((x) => `${Number(x.Cost ?? 1)} ${name(x.ResourceType)}`);
  return [`the next unit is the ${own ? own.name : name(type)}${tech ? `, learned with ${name(tech)}` : ''}${needs.length ? `, and it takes ${andList(needs)}` : ''}`];
}

/** Of the units of the mod that start with a promotion: what each is upgraded to. */
function upgradesOfHolders(r: Reading, view: ItemView): string[] {
  return r.project.components.flatMap((c) => {
    const unit = r.use.views.get(c.id);
    if (unit?.table !== 'Units' || !unit.rows('Unit_FreePromotions').some((row) => row.PromotionType === view.ownType)) return [];
    return upgradeWords(r, unit).map((words) => `for the ${c.name}, ${words}`);
  });
}

/** The city look, and the one to compare with: the civilization a new one looks like, while it has the same city look. */
function lookWords(r: Reading, c: ModComponent, view: ItemView): string[] {
  if (view.table !== 'Civilizations') return [];
  const lookOf = (v: ItemView) => cityLookOf(Object.fromEntries(CITY_LOOK_COLUMNS.map((col) => [col, v.get(col)])));
  const look = lookOf(view);
  const like = isNew(c, 'civilization') ? borrowedLook(c).civ : undefined;
  return [
    look ? CITY_LOOK_OPTIONS.find((o) => o.values.ArtStyleType === look.type && o.values.ArtStyleSuffix === look.suffix && o.values.ArtStylePrefix === look.prefix)?.label ?? look.label : '',
    look && like && lookOf(gameRowView('civilization', like, r.ctx)) === look ? `compare it with ${nameOfType(r, like)}, which it looks like` : '',
  ];
}

/** The music on the map; and a new leader's theme in diplomacy. */
function soundtrackWords(r: Reading, c: ModComponent, view: ItemView): string[] {
  const label = columnLabel('Civilizations', 'SoundtrackTag');
  if (isNew(c, 'civilization')) return [`${label}: ${musicWords(soundtrackOf(c).words, ownMusicMoods(r.project, c.id))}`];
  return [`${label}: ${gameSoundtrackWords(view.get('SoundtrackTag'))}`];
}
const themeWords = (_r: Reading, c: ModComponent): string[] => (isNew(c, 'civilization') ? [`${fieldLabel('civilization', 'ext.leaderMusic')?.label ?? ''}: ${musicWords(leaderThemeWords(c), ownThemeMoods(c))}`] : []);

/** What a unique unit or building stands in for, and what it is learned with. */
function replacesWords(r: Reading, c: ModComponent, view: ItemView): string[] {
  const base = 'new' in c.row ? c.row.new : undefined;
  const tech = view.get('PrereqTech');
  return base ? [`replaces the ${nameOfType(r, base)}${tech ? `, learned with ${nameOfType(r, tech)}` : ''}`] : [];
}

/** How fast influence changes with the ability, at Standard speed, as the game works it out (whole hundredths). */
function influenceWords(r: Reading, c: ModComponent): string[] {
  const set = r.use.facts.find((f) => f.owner === c.id && f.table === 'Traits' && f.values.CityStateFriendshipModifier !== undefined)?.values.CityStateFriendshipModifier;
  const n = Number(set);
  if (!Number.isFinite(n)) return [];
  return [`${columnLabel('Traits', 'CityStateFriendshipModifier')}: ${n}, so at Standard speed influence falls by ${Math.max(0, 100 - Math.trunc(n / 2)) / 100} a turn where it would fall by 1, and comes back by ${(100 + n) / 100} where it would come back by 1`];
}

/** The technologies a city-state waits for before it asks for a resource. */
function resourceTechs(r: Reading, _c: ModComponent, view: ItemView): string[] {
  const techs = [...new Set([view.get('TechReveal'), view.get('TechCityTrade')].filter((t) => typeof t === 'string' && t !== ''))];
  return techs.length ? [`learn ${andList(techs.map((t) => nameOfType(r, t)))}`] : [];
}

/** Choices that are no column or list of the item, by the marker that brings the test in. */
const MARKERS: Readonly<Record<string, (r: Reading, c: ModComponent, view: ItemView) => string[]>> = {
  'method:resource.scatter': scatterWords,
  'text:translated': (r, c) => [`translated into ${andList([...(r.use.languages.get(c.id) ?? [])])}`],
  'text:name-grammar': (r, c) => r.use.grammar.get(c.id) ?? [],
  'text:non-ascii': (r, c) => [some([...new Set(r.use.accented.get(c.id) ?? [])], ', ')],
};
/** Tests whose steps need more of an item than what brings them in. */
export const TEST_CHOICES: Readonly<Record<string, (r: Reading, c: ModComponent, view: ItemView) => string[]>> = {
  // Where it is not found is not where it was meant to be.
  G4: () => [],
  G35: lookWords,
  G110: (r, _c, view) => upgradesOfHolders(r, view),
  G113: (r, _c, view) => upgradeWords(r, view),
  G473: (r, _c, view) => [groundWords(r, view)],
  G490: (r, _c, view) => upgradeWords(r, view),
  // The two numbers the lists go by, not the rest of the speed.
  G502: (r, c, view) => ['GrowthPercent', 'VictoryDelayPercent'].filter((x) => view.get(x) !== undefined).map((x) => columnWordsOf(r, c, 'GameSpeeds', x, view.get(x))),
  G631: resourceTechs,
  G632: influenceWords,
  G638: replacesWords,
  G644: soundtrackWords,
  G645: themeWords,
};

/** What the mod sets that a test speaks of, a line each; empty when the test speaks of nothing picked. */
export function chosenFor(row: Pick<GameTestRow, 'id' | 'steps' | 'claim'>, matched: readonly Matched[], project: ModProject, prefix: string, use: ModUse): string[] {
  const r: Reading = { project, use, ctx: { project, prefix } };
  const speaks = SPEAKS_OF_CHOICES.test(`${row.steps} ${row.claim}`);
  const byOwner = new Map<string, string[]>();
  // A name no list has words for (a hand edit) is still said in words.
  const plain = (words: string) => withOwnNames(words, r.ctx).replace(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]*[A-Z0-9]\b/g, (type) => gameTypeLabel(type));
  const say = (owner: string, words: readonly string[]) => byOwner.set(owner, [...(byOwner.get(owner) ?? []), ...words.filter(Boolean).map(plain)]);
  for (const { subject, owners } of matched) {
    if (subject.kind !== 'parts') continue;
    const parts = subject.groups.flat().filter((p) => !p.not);
    if (parts.some((p) => p.kind === 'marker' && p.prefix === 'text' && p.name === 'missing-language')) {
      say('project', [`it has no words in ${andList(use.missingLanguages)}`]);
      continue;
    }
    for (const owner of owners) {
      const view = use.views.get(owner);
      const c = view?.component;
      if (!c) continue;
      const more = TEST_CHOICES[row.id];
      if (more) {
        say(owner, more(r, c, view));
        continue;
      }
      // A test of a picture, a sound or a model is about that, not about the item's settings.
      const media = parts.some((p) => p.kind === 'marker' && ['picture', 'sound', 'pack'].includes(p.prefix));
      for (const p of parts) {
        if (p.kind === 'marker') {
          const special = MARKERS[`${p.prefix}:${p.name}`];
          if (special) say(owner, special(r, c, view));
          else if (speaks && !media && (p.prefix === 'new' || p.prefix === 'change' || p.prefix === 'value' || p.name.startsWith('civ.trait'))) say(owner, ownChoices(r, c, view));
        } else if (!p.end) {
          if (childTableSpec(p.table)) say(owner, listWords(r, view, p.table, p));
          else if (p.column) {
            for (const f of use.facts.filter((x) => x.owner === owner && x.table === p.table)) {
              for (const column of [p.column, ...(WITH[`${p.table}.${p.column}`] ?? [])]) if (f.values[column] !== undefined) say(owner, [columnWordsOf(r, c, p.table, column, f.values[column])]);
            }
          }
        }
      }
    }
  }
  const items = [...byOwner].map(([owner, words]) => ({ owner, words: [...new Set(words)] })).filter((x) => x.words.length > 0);
  const nameOf = (owner: string) => use.views.get(owner)?.component?.name.trim();
  // The same for every item (nine languages each) is said once.
  const same = items.length > 1 && items.every((x) => x.words.join() === items[0]!.words.join());
  return (same ? items.slice(0, 1) : items).map(({ owner, words }) => `${items.length > 1 && !same && nameOf(owner) ? `${nameOf(owner)}: ` : ''}${some(words, '; ', 12)}`);
}

