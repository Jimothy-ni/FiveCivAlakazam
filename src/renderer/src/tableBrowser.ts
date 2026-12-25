import { ruleTitleByName } from '../../core/schema/ruleTopics';
import { ruleOwners } from './ruleOwners';
import { existingItemChange } from './existingItemChange';
import { isTweak, type ModComponent, type TweakComponent } from '../../core/types';
import { PLACED_LISTS, shownOnce } from '../../core/schema/baseRows';
import { parseCsv } from '../../core/vendor/modules/csv';
import { gameTableOf } from '../../core/schema/listTables';
import { gameTables } from '../../core/gameTables.generated';
import { humanizeColumn } from '../../core/format';
import { gameNameOf } from '../../core/generate/shared';
import { NAMED_BY, NAMED_BY_LESS, OWN_LIST, OWN_LIST_LESS } from './linkWords';
import { foldSearch, otherName } from './ui';
import { childTableSpec, childValueWords, describeChildRow } from '../../core/schema/childTables';
import { columnLabel, columnSpec } from '../../core/schema/tableFields';
import { POST_DEFINE_BY_NAME, POST_DEFINE_LEFT_OUT_BY_NAME } from '../../core/schema/postDefines';
import { DEFINE_BY_NAME, POST_DEFINE_NAMES, TWEAK_TARGETS } from '../../core/schema/tweaks';

export type Cells = Record<string, string>;
/** The reference rows are read-only. Parse them once, only when the table
 * browser is loaded. The same references power links in both directions. */
const files = import.meta.glob<string>('../../../docs/reference/civ5db/*.csv', { eager: true, query: '?raw', import: 'default' });
export const tables = Object.keys(gameTables);
export const reference: Record<string, Cells[]> = {};
const typeOwners = new Map<string, string>();
const repeated = new Set<string>();
for (const table of tables) {
  const csv = files[`../../../docs/reference/civ5db/${table}.csv`]!;
  const [, ...rows] = parseCsv(csv.replace(/^\uFEFF/, ''));
  reference[table] = rows.map((cells) => {
    const row = Object.fromEntries(gameTables[table]!.map((column, i) => [column, cells[i] ?? '']));
    if (row.Type) {
      if (typeOwners.has(row.Type)) repeated.add(row.Type);
      else typeOwners.set(row.Type, table);
    }
    return row;
  });
}

const categories: [string, RegExp][] = [
  ['Art, sound and animation', /^(Art|Audio|Animation|Icon|Entity|MovementRate)/],
  ['Computer players', /^(AI|MultiUnit|Tactical|Military|CitySpecial|Economic|Emphasize|Flavor)/],
  ['Units and promotions', /^(Unit|SpecialUnit|Domain|Automate|Mission|Command|Builds?$|Build_|BuildFeatures)/],
  ['Buildings and cities', /^(Building|Project|Process|Specialist|City|Hurry|SpecialBuilding)/],
  ['Civilizations and leaders', /^(Civilization|MajorCiv|MinorCiv|Leader|Trait|Diplomacy|PlayerColor|Color|Personality)/],
  ['Maps, resources and improvements', /^(Map|World|Terrain|Resource|Feature|Improvement|Route|Natural_Wonder|Region|Climate|SeaLevel|FakeFeature|Yield|Plot|River)/],
  ['Policies, culture and religion', /^(Polic|Belief|Religion|GreatWork|GreatPerson|Branch|Culture|Faith)/],
  ['Technologies and eras', /^(Tech|Era)/],
  ['Victories and World Congress', /^(Victor|Resolution|League|Vote|SmallAward)/],
  ['Game rules and setup', /^(Game|Handicap|Define|PostDefine|Goody|Turn|Calendar|Player|Speed|Option)/],
];
export function category(table: string) {
  return categories.find(([, pattern]) => pattern.test(table))?.[0] ?? 'Other settings and screens';
}

const special: Record<string,string> = {
  UnitPromotions: 'Promotions', Unit_FreePromotions: 'Starting promotions for units', Units: 'Units',
  UnitPromotions_UnitCombats: 'Combat types eligible for promotions', UnitCombatInfos: 'Combat types',
  Civilization_UnitClassOverrides: 'Unique units for civilizations', Buildings: 'Buildings and wonders',
  Defines: 'Game rules', PostDefines: 'Rules set after loading', MovementRates: 'Unit movement animation',
  SpecialUnits: 'Kinds of carried unit', MinorCivTraits: 'Kinds of city-state', Routes: 'Roads and railroads',
  FakeFeatures: 'Civilopedia pages for lakes and rivers', BuildFeatures: 'Build action · What happens to land cover',
};
const capital = (words: string) => words[0]!.toUpperCase() + words.slice(1);
/** "City-states", "Social policies": the many of a kind, from its noun. */
const many = (noun: string) => capital(noun).replace(/([^aeiou])y$/, '$1ie').replace(/(s|x|ch|sh)$/, '$1e') + 's';
const tableNames = new Map<string, string>();
/** A list in words: the many of its kind ("Difficulty levels"), or for a list of an item, the item and what it lists ("Unit · Upgrades to"). */
export function tableName(table: string): string {
  let name = tableNames.get(table);
  if (name === undefined) tableNames.set(table, name = nameTable(table));
  return name;
}
function nameTable(table: string): string {
  if (special[table]) return special[table];
  const spec = childTableSpec(table);
  if (spec) {
    const area = TWEAK_TARGETS.find(a => a.childTables.some(list => list.table === table))
      ?? TWEAK_TARGETS.find(a => a.childTables.some(list => gameTableOf(list.table) === table));
    const of = area ? capital(area.noun) : table.includes('_') ? humanizeColumn(table.split('_')[0]!) : '';
    return of ? `${of} · ${spec.label}` : spec.label;
  }
  const area = TWEAK_TARGETS.find(a => a.table === table);
  return area ? many(area.noun) : humanizeColumn(table);
}
export function cellName(table: string, key: string) {
  if (key === 'Type') return 'Game identifier';
  if (key === 'ID') return 'Number in the list';
  const col = childTableSpec(table)?.columns.find((c) => c.column === key);
  const spec = columnSpec(table, key)?.spec;
  // Raw values use the game's units, even if a guided editor converts them.
  return (spec && ('scale' in spec || 'inverse' in spec)) || col?.scale
    ? humanizeColumn(key)
    : col?.label ?? columnLabel(table, key);
}

/** Use exactly the choices the existing editors offer. A PostDefine also
 * appears in Defines after loading, and both entries can identify the same saved change. */
export function guided(table: string, row: Cells) {
  if (table === 'Defines' || table === 'PostDefines') {
    const name = row.Name ?? '';
    const post = table === 'PostDefines' || POST_DEFINE_NAMES.has(name);
    if (!(post ? POST_DEFINE_BY_NAME : DEFINE_BY_NAME).has(name)) return undefined;
    return TWEAK_TARGETS.find(area => area.target === (post ? 'postDefine' : 'defines'));
  }
  return TWEAK_TARGETS.find(area => area.table === table && area.types.has(guidedKey(table, row, area.keyColumn)));
}

/** The same game table can be edited as a list on either of two items. */
const lists = TWEAK_TARGETS.flatMap(area => area.childTables.flatMap(list => {
  const spec = childTableSpec(list.table);
  return spec && !spec.noEffect ? [{ area, spec, table: gameTableOf(list.table) }] : [];
}));

export function owners(table: string, row?: Cells) {
  return lists.filter(list => list.table === table && (!row?.[list.spec.parent] || list.area.types.has(row[list.spec.parent]!)));
}

/** Resolve the same owner as Add. A list with no example rows can still
 * belong to an existing project change. Never infer owners from new items. */
export function existingChanges(components: readonly ModComponent[], origin: string | undefined, table: string,
  row: Cells | undefined, area: ReturnType<typeof guided>, lists: ReturnType<typeof owners>) {
  const links: { change: TweakComponent; list?: { table: string; label: string } }[] = [];
  const changes = components.filter(isTweak);
  if (area && row) {
    const key = guidedKey(table, row, area.keyColumn);
    // A single global rules change can hold several names in its columns.
    const change = area.target === 'defines'
      ? ruleOwners(changes).owners.get(key)
      : area.target === 'postDefine'
        ? ruleOwners(changes, changes.find(c => c.id === origin)).defaults.get(key)
        : existingItemChange(changes, area.target, key, { originId: origin });
    if (change) links.push({ change });
  }
  for (const { area: owner, spec } of lists) {
    const parent = row?.[spec.parent];
    const keys = parent ? [parent] : new Set(changes.filter(c => c.area === owner.target).map(c => c.row.existing));
    for (const key of keys) {
      if (!owner.types.has(key)) continue;
      const edited = changes.filter(c => c.area === owner.target && c.row.existing === key && c.lists?.[spec.table]);
      const change = existingItemChange(edited.length ? edited : changes, owner.target, key, { originId: origin });
      if (change) links.push({ change, list: spec });
    }
  }
  return links;
}

export function unavailable(table: string, row?: Cells) {
  if (table === 'Defines' || table === 'PostDefines') {
    const excluded = POST_DEFINE_LEFT_OUT_BY_NAME.get(row?.Name ?? '');
    if (excluded) return excluded.reason;
  }
  if (/^(MapScript|Maps$|Map_|ArtDefine|Audio_|IconFont|Animation|EntityEvent)/.test(table)) return 'Maps, music and models come in as files: open Maps and media in the side list.';
  if (table === 'Missions') return 'You can only change the ones that have a button in the game: look for “Unit action button” under “Add to your mod”. What each one does cannot be changed.';
  if (table === 'Diplomacy_Responses' && row?.LeaderType === 'GENERIC') return 'These lines are shared by all leaders. Choose an individual leader to change their lines.';
  const why = childTableSpec(table)?.noEffect;
  if (why) return 'Changing this list has no effect because ' + why + '.';
  const hidden = TWEAK_TARGETS.flatMap(area => area.hiddenLists).find(list => list.table === table);
  if (hidden) return hidden.reason;
  const area = TWEAK_TARGETS.find(target => target.table === table) ?? lists.find(list => list.table === table)?.area;
  if (area && row) return 'This ' + area.noun + ' cannot be changed in 5CAM.';
  return row ? '5CAM cannot change this one. Look at the items linked to it for settings you can change.'
    : '5CAM cannot change this list.';
}

export function guidedKey(table: string, row: Cells, key: string) {
  return table === 'MovementRates' ? `${row.Type}__${row.NumHexes}` : row[key] ?? '';
}

const explicit: Record<string, string> = {
  UnitType: 'Units', UnitClassType: 'UnitClasses', UnitCombatType: 'UnitCombatInfos', PromotionType: 'UnitPromotions',
  TechType: 'Technologies', PrereqTech: 'Technologies', BuildingType: 'Buildings', BuildingClassType: 'BuildingClasses',
  CivilizationType: 'Civilizations', LeaderType: 'Leaders', VictoryType: 'Victories', ProjectType: 'Projects',
  YieldType: 'Yields', PolicyType: 'Policies', BeliefType: 'Beliefs', FeatureType: 'Features', TerrainType: 'Terrains',
  ImprovementType: 'Improvements', RouteType: 'Routes', ResourceType: 'Resources', TraitType: 'Traits',
  SpecialistType: 'Specialists', EraType: 'Eras', ReligionType: 'Religions', ResolutionType: 'Resolutions',
};
interface Relation { table: string; column: string; target: string }
export const relations: Relation[] = [];
for (const table of tables) {
  for (const column of gameTables[table]!) {
    if (column === 'Type' || column === 'ID') continue;
    const spec = childTableSpec(table)?.columns.find((c) => c.column === column);
    let target = (spec?.kind === 'ref' && spec.refTable) || explicit[column];
    if (!target) {
      const found = new Set<string>();
      for (const row of reference[table]!) {
        const value = row[column]!;
        const owner = typeOwners.get(value);
        if (owner && !repeated.has(value)) found.add(owner);
      }
      if (found.size === 1) target = [...found][0];
    }
    if (target && gameTables[target]?.includes('Type')) relations.push({ table, column, target });
  }
}

/**
 * The words the item pickers have for a table's rows, by key. The game's own names say little for a rank or a computer
 * player's plan. Units, buildings, leaders and rules go by their names: their pickers add an era, a pack or a code.
 */
const pickerNames = new Map<string, Map<string, string>>();
function pickerName(table: string, key: string): string | undefined {
  let names = pickerNames.get(table);
  if (!names) {
    const area = TWEAK_TARGETS.find(a => a.table === table);
    names = new Map(!area || ['unit', 'building', 'leader', 'defines', 'postDefine'].includes(area.target) ? []
      : area.groups.flatMap(g => g.options.map(o => [o.value, o.label.split(' — ')[0]!] as const)));
    pickerNames.set(table, names);
  }
  return names.get(key);
}
function nameOfType(type: string): string {
  return pickerName(typeOwners.get(type) ?? '', type) ?? gameNameOf(type);
}

export function nameOfRow(table: string, row: Cells): string {
  const picked = pickerName(table, guidedKey(table, row, TWEAK_TARGETS.find(a => a.table === table)?.keyColumn ?? 'Type'));
  if (picked) return picked;
  if (row.Type) {
    const name = gameNameOf(row.Type) || row.Type;
    return table === 'MovementRates' ? `${name} · ${row.NumHexes} ${row.NumHexes === '1' ? 'tile' : 'tiles'}` : name;
  }
  // A global rule by the Game rules page's title for it (one word source).
  if (table === 'Defines') return row.Name ? ruleTitleByName(row.Name) : '';
  if (table === 'PostDefines') return POST_DEFINE_BY_NAME.get(row.Name ?? '')?.label ?? humanizeColumn(row.Name?.toLowerCase() ?? '');
  return rowPieces(table, row) || (row.ID ? `Entry ${row.ID}` : 'An entry without words');
}

/** Whether a word is a code of the game's: capitals with underscores ("AS2D_SELECT_ARCHER"). */
const isCode = (words: string) => /[A-Z][A-Z0-9]*_[A-Z0-9_%]+/.test(words);
/** Labels of a number that say no more than the heading of its list: it stands bare after the name ("Swordsman 1"). */
const BARE = /^(Amount|How many|How much|How often|Culture|Happiness|Tourism|Experience|Weight|Shown|Added per point)\b/;
/** Numbers whose label does not read before them; '' leaves one out. */
const FIGURE_WORDS: Readonly<Record<string, (n: number) => string>> = {
  'Belief_YieldChangePerXForeignFollowers.ForeignFollowers': (n) => `1 for every ${n}`,
  'Process_ProductionYields.Yield': (n) => `${n}%`,
  // The heading says hundredths.
  'CitySpecialization_TargetYields.Yield': (n) => String(n),
  'Unit_YieldFromKills.Yield': (n) => `${n}% of the enemy’s strength`,
  'Trait_ExtraYieldThresholds.Yield': (n) => `on tiles with ${n} or more`,
  // The same number as the one shown.
  'Project_VictoryThresholds.MinThreshold': () => '',
  'Improvement_ResourceTypes.DiscoveryRand': (n) => `may turn up under it, 1 chance in ${n}`,
};
/** A number of a row in words: with what it is, unless the heading of its list says that. */
function figureWords(table: string, column: string, value: string, several: boolean): { text: string; bare: boolean } {
  const n = Number(value);
  const own = FIGURE_WORDS[`${table}.${column}`];
  if (own) return { text: own(n), bare: /^\d/.test(own(n)) };
  const spec = childTableSpec(table)?.columns.find(c => c.column === column);
  const label = spec?.label ?? humanizeColumn(column);
  const lower = label[0]!.toLowerCase() + label.slice(1);
  if (spec?.kind === 'percent' || /percent|%/i.test(label)) return { text: `${n > 0 ? '+' : ''}${n}%${several ? ` ${lower}` : ''}`, bare: !several };
  const said = /hundredths/i.test(label) ? n / 100 : spec?.scale ? n / spec.scale : n;
  return several || !BARE.test(label) && !/hundredths/i.test(label) ? { text: `${lower} ${said}`, bare: false } : { text: String(said), bare: true };
}
/** A name a row holds, in words: another item's, or what the editors call it; '' for a code with neither. */
function nameWords(table: string, column: string, value: string): string {
  const owner = typeOwners.get(value);
  if (owner && hasTableWords(owner)) return nameOfType(value);
  const spec = childTableSpec(table);
  const said = spec?.columns.some(c => c.column === column) ? childValueWords(spec, column, value).split(' — ')[0]! : value;
  if (said !== value || !/^[A-Z0-9_%]+$/.test(value)) return isCode(said) ? '' : said;
  return owner ? nameOfType(value) : '';
}
/** A row of a list whose rows are told apart by their place (a game speed's steps), with its place among its owner's: 1 for the first. The game's table has no column for it. */
function withPlace(table: string, parent: string, row: Cells): Cells {
  const place = PLACED_LISTS[table];
  return place ? { ...row, [place]: String(rowsWith(table, parent, row[parent] ?? '').indexOf(row) + 1) } : row;
}
/** Lists whose words the game's tables give only a number for: from their owner's side they are counted, as its sounds are. */
const NAMELESS = new Set(['Civilization_SpyNames']);
/**
 * A row without a name of its own in words ("Settler · Expansion 21"), leaving out column `but` (the item it is read
 * from): the names it holds, then its numbers. One whose values are codes, or numbers alone, is said as its editor says
 * it ("Theming bonus of +2 …"), when that has words; '' when nothing does.
 */
function rowPieces(table: string, row: Cells, but?: string): string {
  const spec = childTableSpec(table);
  const flags = new Set(spec?.columns.filter(c => c.kind === 'flag').map(c => c.column));
  const values = Object.entries(row).filter(([k, value]) => k !== 'ID' && k !== but && !flags.has(k) && !(table === 'Building_PrereqBuildingClasses' && k === 'NumBuildingNeeded') && value && !['0', '0.0', 'false', 'true'].includes(value));
  const isNumber = (v: string) => /^-?[\d.]+$/.test(v);
  const names = values.filter(([, v]) => !isNumber(v)).slice(0, 3).map(([k, v]) => ({ k, words: nameWords(table, k, v) }));
  const own = names.filter(n => n.k !== spec?.parent);
  if (spec && (own.some(n => !n.words) || !own.length && (!but || but === spec.parent) && Object.keys(row).some(k => k !== 'ID' && k !== spec.parent && row[k]))) {
    const said = describeChildRow(spec, withPlace(table, spec.parent, row));
    const whose = but === spec.parent ? '' : names.find(n => n.k === spec.parent)?.words ?? '';
    // From the other side the row is a link to its owner, whose name is enough.
    if (but && but !== spec.parent && whose) return whose;
    if (said && !isCode(said)) return [whose, said].filter(Boolean).join(' · ');
  }
  const numbers = values.filter(([, v]) => isNumber(v));
  const several = numbers.length > 1 && !numbers.some(([k]) => FIGURE_WORDS[`${table}.${k}`]);
  const figures = numbers.map(([k, v]) => figureWords(table, k, v, several)).filter(f => f.text).slice(0, 3);
  const words = names.map(n => n.words).filter(Boolean).join(' · ');
  return [words, figures.map(f => f.text).join(', ')].filter(Boolean).join(figures[0]?.bare ? ' ' : ', ');
}

/** Whether a row holds the values. A key of several columns ("PromotionPrereqOr1|PromotionPrereqOr2") asks for it in any of them. */
export function matches(row: Cells, where: Record<string, string | null>) {
  return Object.entries(where).every(([key, value]) => key.split('|').some(column => row[column] === (value ?? '')));
}

/** A number the game stores with its decimals ("0.0", "1.50f") as people write it; anything else as it is. */
export const plainNumber = (value: string): string => (/^-?\d+\.\d+f?$/.test(value) ? String(parseFloat(value)) : value);

/**
 * Whether a table has words of its own in the one word source (a name above, a list's spec, or the change area
 * that edits it). One without is shown only with "Show game names" on, since its name would be the game's own
 * ("Unit gameplay 2 D scripts").
 */
export function hasTableWords(table: string): boolean {
  return !!special[table] || !!childTableSpec(table) || TWEAK_TARGETS.some((area) => area.table === table);
}


/**
 * A stored value in words, for "Show game names" off: another item's Type by that item's name (when its list has
 * words of its own), a text key or an art entry as what it is. Numbers and words are as stored.
 */
export function valueWords(value: string): string {
  const owner = typeOwners.get(value);
  if (owner && !repeated.has(value)) return hasTableWords(owner) ? nameOfType(value) : 'One of the game’s own entries';
  if (/^TXT_KEY_/.test(value)) return 'One of the game’s texts';
  if (/^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/.test(value)) return 'One of the game’s own entries';
  return value;
}

/** Whether a page of a list may show: one with words of its own, or any with "Show game names" on. */
const shows = (table: string, names: boolean) => names || hasTableWords(table);

/** The topics in the order a newcomer looks for them, and in each the lists of items they know best first. */
const TOPIC_ORDER = ['Units and promotions', 'Buildings and cities', 'Civilizations and leaders', 'Technologies and eras', 'Policies, culture and religion',
  'Maps, resources and improvements', 'Victories and World Congress', 'Game rules and setup', 'Computer players', 'Art, sound and animation', 'Other settings and screens'];
const BEST_KNOWN = ['Units', 'UnitPromotions', 'UnitCombatInfos', 'Buildings', 'Projects', 'Specialists', 'Processes', 'Civilizations', 'Leaders', 'Traits', 'MinorCivilizations',
  'Technologies', 'Eras', 'Policies', 'PolicyBranchTypes', 'Beliefs', 'Resources', 'Improvements', 'Terrains', 'Features', 'Natural_Wonder_Placement', 'Victories', 'Resolutions',
  'Defines', 'HandicapInfos', 'GameSpeeds', 'GoodyHuts', 'Worlds'];
const known = (table: string) => { const at = BEST_KNOWN.indexOf(table); return at < 0 ? BEST_KNOWN.length : at; };
const itemTables = new Set(TWEAK_TARGETS.map(area => area.table));
const inOrder = (a: string, b: string) => known(a) - known(b) || tableName(a).localeCompare(tableName(b));

interface Topic {
  name: string;
  /** The lists of items (units, promotions), which 5CAM can change. */
  items: string[];
  /** The rest: what each item has or needs, and the game's own bookkeeping. */
  more: string[];
}
/** Every list that shows, by topic. */
export function topics(names: boolean): Topic[] {
  return TOPIC_ORDER.map(name => {
    const all = tables.filter(t => shows(t, names) && category(t) === name).sort(inOrder);
    return { name, items: all.filter(t => itemTables.has(t)), more: all.filter(t => !itemTables.has(t)) };
  }).filter(t => t.items.length + t.more.length);
}

/** A table's rows in its picker's groups (units by era), then the ones 5CAM leaves alone; one group without a heading where it has none. */
const grouped = new Map<string, { head: string; rows: Cells[] }[]>();
export function rowGroups(table: string): { head: string; rows: Cells[] }[] {
  const done = grouped.get(table);
  if (done) return done;
  const area = TWEAK_TARGETS.find(a => a.table === table);
  const left = new Set(reference[table]!);
  const groups: { head: string; rows: Cells[] }[] = [];
  if (area) {
    const byKey = new Map(reference[table]!.map(row => [guidedKey(table, row, area.keyColumn), row]));
    for (const g of area.groups) {
      const rows = g.options.map(o => byKey.get(o.value)).filter((row): row is Cells => !!row && left.delete(row));
      if (rows.length) groups.push({ head: g.label, rows });
    }
  }
  if (left.size) groups.push({ head: 'Only to look at', rows: [...left] });
  if (groups.length === 1) groups[0]!.head = '';
  grouped.set(table, groups);
  return groups;
}

/** What people choose an item by: a line under its name, and figures. */
export interface Figure {
  column: string; head: string; said: string; drop?: 'rj-drop-1' | 'rj-drop-2';
  /** A row whose figure is another one than the heading says: that one, and the word for it. */
  instead?: (row: Cells) => { value: string; kind: string } | undefined;
  /** Its column's width in rem, where the words in it are longer than its heading. */
  rem?: number;
}
interface Facts { note?: (row: Cells) => string; noteHead?: string; figures?: Figure[] }
const first = (table: string, where: Cells) => reference[table]!.find(row => matches(row, where));
const named = (type: string | undefined, before = '') => type ? before + nameOfType(type) : '';
const after = (column: string) => ({ note: (row: Cells) => named(row[column], 'Needs '), noteHead: 'Needs' });
const cost: Figure = { column: 'Cost', head: 'Cost', said: 'cost' };
/** Archers, ships that bombard, aircraft and missiles fight with their ranged strength; the two nuclear weapons with none. */
const otherStrength = (row: Cells) => Number(row.RangedCombat) > 0 ? { value: row.RangedCombat!, kind: 'ranged' }
  : Number(row.NukeDamageLevel) > 0 ? { value: '', kind: 'nuclear' } : undefined;
const FACTS: Record<string, Facts> = {
  Units: { ...after('PrereqTech'), figures: [{ column: 'Combat', head: 'Strength', said: 'strength', instead: otherStrength, rem: 5.2 }, { column: 'Moves', head: 'Moves', said: 'moves', drop: 'rj-drop-2' }, cost] },
  Buildings: { ...after('PrereqTech'), figures: [{ column: 'GoldMaintenance', head: 'Upkeep', said: 'upkeep', drop: 'rj-drop-2' }, cost] },
  Projects: { ...after('TechPrereq'), figures: [cost] },
  Technologies: { figures: [cost] },
  Builds: after('PrereqTech'),
  Resources: { note: row => named(row.TechReveal, 'Seen after '), noteHead: 'Seen after', figures: [{ column: 'Happiness', head: 'Happiness', said: 'happiness' }] },
  Improvements: { note: row => named(row.CivilizationType, 'Only for '), noteHead: 'Only for' },
  Civilizations: { note: row => named(first('Civilization_Leaders', { CivilizationType: row.Type! })?.LeaderheadType, 'Led by '), noteHead: 'Led by' },
  Leaders: { note: row => named(first('Civilization_Leaders', { LeaderheadType: row.Type! })?.CivilizationType, 'Leads '), noteHead: 'Leads' },
  Traits: { note: row => named(first('Leader_Traits', { TraitType: row.Type! })?.LeaderType, 'Of '), noteHead: 'Of' },
  Defines: { figures: [{ column: 'Value', head: 'Value', said: 'value' }] },
};
export const factsOf = (table: string): Facts => FACTS[table] ?? {};

/**
 * The settings in which the game keeps "none" as -1, and what that says. In every other one -1 is a number: a yield taken
 * away, a border that grows sooner. tests/game-links.test.ts holds each column of the game with a -1 to one or the other.
 */
const NONE = 'None';
const MINUS_ONE: Readonly<Record<string, string>> = {
  'Units.Cost': 'Cannot be trained', 'Units.HurryCostModifier': 'Cannot be bought', 'Units.AdvancedStartCost': 'Not offered', 'Units.MinAreaSize': 'Anywhere', 'Units.NukeDamageLevel': NONE,
  'Buildings.Cost': 'Cannot be built', 'Buildings.HurryCostModifier': 'Cannot be bought', 'Buildings.MinAreaSize': 'The usual', 'Buildings.MutuallyExclusiveGroup': NONE,
  'Projects.Cost': 'Cannot be built', 'Projects.MaxGlobalInstances': 'No limit', 'Improvements.RequiresXAdjacentLand': NONE, 'TacticalMoves.Priority': 'Never made',
  'BuildingClasses.MaxGlobalInstances': 'No limit', 'BuildingClasses.MaxTeamInstances': 'No limit', 'BuildingClasses.MaxPlayerInstances': 'No limit',
  'UnitClasses.MaxGlobalInstances': 'No limit', 'UnitClasses.MaxTeamInstances': 'No limit', 'UnitClasses.MaxPlayerInstances': 'No limit',
  'Building_PrereqBuildingClasses.NumBuildingNeeded': 'In every city', 'Religions.EarliestFoundDate': NONE, 'Commands.IconIndex': NONE, 'InterfaceModes.IconIndex': NONE, 'Missions.IconIndex': NONE,
  'HandicapInfos.PortraitIndex': NONE, 'Leaders.PortraitIndex': NONE, 'Natural_Wonder_Placement.EligibilityMethodNumber': NONE, 'Natural_Wonder_Placement.TileChangesMethodNumber': NONE,
  'Technologies.AdvancedStartCost': 'Not offered', 'Technologies.ScenarioTechButton': NONE,
};
/** What a -1 says in a setting where it is no number; undefined for a number. */
export const minusOne = (table: string, column: string): string | undefined => MINUS_ONE[`${table}.${column}`];

/* ---------------------------------------------------------------- search */

interface Found { table: string; row: Cells; label: string; rank: number }
interface Indexed { table: string; row: Cells; label: string; term: string; other: string }
let index: Indexed[] | undefined;
/** Every item of the game by the names people know it by. Built on the first search. */
function searchIndex(): Indexed[] {
  return index ??= tables.filter(t => itemTables.has(t) || reference[t]![0]?.Type).sort(inOrder).flatMap(table => rowGroups(table).flatMap(g => g.rows.map(row => {
    const label = nameOfRow(table, row);
    return { table, row, label, term: foldSearch(label), other: foldSearch(`${row.Type ? gameNameOf(row.Type) : row.Name ?? ''} ${otherName(row.Type)} ${row.Type ?? ''}`) };
  })));
}
/** The items a search finds by name, in every list: by list, the one with the best match first, and best first in each. */
export function findItems(term: string, names: boolean): Found[] {
  const found: Found[] = [];
  const best = new Map<string, number>();
  for (const i of searchIndex()) {
    if (!shows(i.table, names)) continue;
    const at = i.term.indexOf(term);
    if (at < 0 && !i.other.includes(term)) continue;
    const rank = i.term === term ? 0 : at === 0 ? 1 : at > 0 ? 2 : 3;
    found.push({ table: i.table, row: i.row, label: i.label, rank });
    if (rank < (best.get(i.table) ?? 9)) best.set(i.table, rank);
  }
  // Encyclopedia pages and rules are many and are named after everything: behind the things themselves.
  const place = (t: string) => (['Concepts', 'Defines', 'PostDefines'].includes(t) ? 10 : 0) + best.get(t)!;
  const order = new Map([...best.keys()].sort((a, b) => place(a) - place(b) || known(a) - known(b)).map((t, n) => [t, n]));
  return found.sort((a, b) => order.get(a.table)! - order.get(b.table)! || a.rank - b.rank);
}
/** The lists a search finds, by their words, their topic and, with game names on, their columns. */
export function findLists(term: string, names: boolean): string[] {
  return tables.filter(t => shows(t, names) && [tableName(t), category(t), ...(names ? [t, ...gameTables[t]!] : [])].some(words => foldSearch(words).includes(term))).sort(inOrder);
}
/** The rows of one list with the words in any of their values ("iron working": what needs it). */
export function findByValue(table: string, term: string): Cells[] {
  return rowGroups(table).flatMap(g => g.rows).filter(row => Object.values(row).some(v => v && (foldSearch(v).includes(term) || typeOwners.has(v) && foldSearch(nameOfType(v)).includes(term))));
}

/* ----------------------------------------------------------------- links */

/** The rows of a table by the value of one column. */
const byValue = new Map<string, Map<string, Cells[]>>();
function rowsWith(table: string, column: string, value: string): Cells[] {
  const key = `${table} ${column}`;
  let rows = byValue.get(key);
  if (!rows) {
    rows = new Map();
    for (const row of reference[table]!) if (row[column]) (rows.get(row[column]) ?? rows.set(row[column], []).get(row[column])!).push(row);
    byValue.set(key, rows);
  }
  return rows.get(value) ?? [];
}

export interface Target { table: string; row: Cells }
/** Units and buildings are often named by their class, a table nobody looks for: the class stands for its usual item. */
const CLASSES: Record<string, { usual: string; items: string; column: string }> = {
  UnitClasses: { usual: 'DefaultUnit', items: 'Units', column: 'Class' },
  BuildingClasses: { usual: 'DefaultBuilding', items: 'Buildings', column: 'BuildingClass' },
};
function targetOf(table: string, type: string, names: boolean): Target | undefined {
  const row = rowsWith(table, 'Type', type)[0];
  if (!row) return undefined;
  if (shows(table, names)) return { table, row };
  const stands = CLASSES[table];
  const usual = stands && rowsWith(stands.items, 'Type', row[stands.usual] ?? '')[0];
  return usual && { table: stands.items, row: usual };
}

/** One way an item is linked: through a setting of its own (no `list`), or by the rows of a list that name it. */
export interface LinkGroup {
  label: string;
  list?: { table: string; filter: Cells };
  /** Its own list, which its editor has too. */
  own: boolean;
  to: { words: string; target: Target }[];
}
/**
 * What a list's row leads to besides the item it was found by, which is one of `kind`: another of that kind it names
 * itself (the unique unit, not its civilization), else an item before a kind of yield, or the row itself.
 */
function leadsTo(table: string, row: Cells, from: string, kind: string, names: boolean): Target {
  if (row.Type) return { table, row };
  const others = relations.filter(r => r.table === table && r.column !== from && row[r.column])
    .sort((a, b) => Number(!!CLASSES[a.target]) - Number(!!CLASSES[b.target]))
    .flatMap(r => { const to = targetOf(r.target, row[r.column]!, names); return to ? [{ to, itself: !CLASSES[r.target] }] : []; });
  const same = others.find(o => o.itself && o.to.table === kind)?.to;
  if (same) return same;
  return others.map(o => o.to).find(t => t.table !== 'Yields') ?? others[0]?.to ?? { table, row };
}
/** Columns the game never reads: a link by one would say what is not so. */
const UNUSED = new Set(['Features.GrowthTerrainType']);
/** Rows that say which one it belongs to (a unique unit's civilization): that one is the link, the rest is on its page. Of who starts with a unit, how many is said where it is more than one. */
const BELONGS_TO = new Set(['Civilization_UnitClassOverrides.UnitType', 'Civilization_BuildingClassOverrides.BuildingType', 'Project_VictoryThresholds.ProjectType',
  'Civilization_FreeUnits.UnitClassType', 'Civilization_FreeUnits.CivilizationType']);
/**
 * Whether a list's row says what the heading of its link says, a thing that is given or made: 'more' it does; 'less' says
 * the opposite, which has a heading of its own where there are such rows (NAMED_BY_LESS); 'nothing' names no link: none of
 * a yield (the Mine's hills), a build that leaves the forest standing (the Fort), a kind of unit or building a
 * civilization cannot make (the barbarians' Settler: CvCivilizationInfo::getCivilizationUnits gives none).
 */
function says(table: string, row: Cells): 'more' | 'less' | 'nothing' {
  const cannot = { Civilization_UnitClassOverrides: 'UnitType', Civilization_BuildingClassOverrides: 'BuildingType' }[table];
  if (cannot) return row[cannot] ? 'more' : 'nothing';
  if (table === 'BuildFeatures') return ['', '0', 'false'].includes(row.Remove ?? '') ? 'nothing' : 'more';
  const amount = row.Yield ?? row.YieldChange ?? row.Modifier;
  if (amount === undefined || amount === '') return 'more';
  return Number(amount) === 0 ? 'nothing' : Number(amount) < 0 ? 'less' : 'more';
}
/** The heading of a link by a list: the item's own list by its name, another's by what it means for this item. `less`: of its rows that take away. */
export function linkLabel({ table, column }: { table: string; column: string }, own: boolean, less = false): string {
  const key = `${table}.${column}`;
  const opposite = less && (own ? OWN_LIST_LESS : NAMED_BY_LESS)[key];
  if (opposite) return opposite;
  if (own) return OWN_LIST[key] ?? tableName(table).split(' · ').at(-1)!;
  if (NAMED_BY[key]) return NAMED_BY[key];
  const parent = TWEAK_TARGETS.find(a => a.childTables.some(list => gameTableOf(list.table) === table));
  return `${tableName(parent?.table ?? table)} that name it`;
}
export function linksOf(table: string, row: Cells, names: boolean): LinkGroup[] {
  const groups: LinkGroup[] = [];
  for (const r of relations) {
    const value = r.table === table && row[r.column];
    const target = value && targetOf(r.target, value, names);
    if (!target || target.row === row) continue;
    // "In place of Spearman": a unit's class, by its usual unit.
    const label = CLASSES[r.target]?.column === r.column && !names ? 'In place of' : cellName(table, r.column);
    const same = groups.find(g => g.label === label);
    const link = { words: nameOfRow(target.table, target.row), target };
    if (same) same.to.push(link);
    else groups.push({ label, own: false, to: [link] });
  }
  if (!row.Type) return groups;
  // By its own identifier, and as the usual item of its class.
  const known: { table: string; type: string }[] = [{ table, type: row.Type }];
  for (const [classes, c] of Object.entries(CLASSES)) {
    const type = table === c.items ? row[c.column] : undefined;
    if (type && rowsWith(classes, 'Type', type)[0]?.[c.usual] === row.Type) known.push({ table: classes, type });
  }
  const from = relations.filter(r => !UNUSED.has(`${r.table}.${r.column}`)).flatMap(r => known.filter(k => k.table === r.target && shows(r.table, names) && !(r.table === table && CLASSES[k.table])).map(k => ({ ...r, type: k.type })));
  for (const r of from) {
    // (An army's own text key is spelt like its type: an item that names itself is no link.)
    const rows = rowsWith(r.table, r.column, r.type).filter(found => found !== row && says(r.table, found) !== 'nothing');
    const key = `${r.table}.${r.column}`;
    const own = owners(r.table).some(owner => owner.area.table === table && owner.spec.parent === r.column);
    const goesWith = (found: Cells) => linkLabel(r, own, says(r.table, found) === 'less');
    const quietly = childTableSpec(r.table)?.keptQuiet;
    const targets = (all: Cells[]) => {
      // Rows that give nothing (a leader's situations the game has no words for) are said together, once.
      const quiet = quietly && r.column === childTableSpec(r.table)!.parent ? all.filter(found => quietly(found)) : [];
      const some = quiet.length > 1 ? all.filter(found => !quiet.includes(found)) : all;
      const to = (PLACED_LISTS[r.table] ? some : shownOnce(some)).map(found => {
        const target = leadsTo(r.table, found, r.column, table, names);
        const words = found.Type || itemTables.has(r.table) ? nameOfRow(r.table, found) : BELONGS_TO.has(key) ? nameOfRow(target.table, target.row) : NAMELESS.has(r.table) ? '' : rowPieces(r.table, found, r.column);
        const several = r.table === 'Civilization_FreeUnits' && Number(found.Count) > 1 ? `, ${found.Count}` : '';
        return { words: words + several, target };
      });
      // Rows of codes alone (sound files) are counted: the heading opens them.
      const said = to.filter(t => t.words);
      if (quiet.length > 1) {
        const spec = childTableSpec(r.table)!;
        said.push({ words: `No words in the game for ${quiet.length} more: ${quiet.map(found => childValueWords(spec, spec.key[0]!, found[spec.key[0]!])).join('; ')}`, target: { table: r.table, row: quiet[0]! } });
      }
      return said.length || !some.length ? said : [{ words: some.length === 1 ? '1 entry' : `${some.length} entries`, target: { table: r.table, row: some[0]! } }];
    };
    const label = linkLabel(r, own);
    const to = targets(rows.filter(found => goesWith(found) === label));
    // One heading for columns that say the same: a promotion's nine "one of these first".
    const same = groups.find(g => g.list?.table === r.table && g.label === label);
    if (!same) groups.push({ label, list: { table: r.table, filter: { [r.column]: r.type } }, own, to });
    else if (to.length) {
      const [column] = Object.keys(same.list!.filter);
      same.list!.filter = { [same.to.length ? `${column}|${r.column}` : r.column]: r.type };
      same.to.push(...to.filter(t => !same.to.some(other => other.target.row === t.target.row)));
    }
    const less = rows.filter(found => goesWith(found) !== label);
    if (less.length) groups.push({ label: linkLabel(r, own, true), list: { table: r.table, filter: { [r.column]: r.type } }, own, to: targets(less) });
  }
  // What the item itself has first, then what names it; how computer players weigh it last.
  const last = (g: LinkGroup) => /computer players/i.test(g.label) ? 3 : !g.list ? 0 : g.own ? 1 : 2;
  return groups.sort((a, b) => last(a) - last(b));
}
