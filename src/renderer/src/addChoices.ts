/**
 * What the "Add to your mod" chooser offers, as data: the kinds you can create, the kinds of game item you can
 * change, and one search over both, the game's own items and the game rules. Both lists are grouped by the same
 * purposes (core areaPurposes.ts), and every kind is named by the one word source: a new kind's registry label, a
 * change area's `areaLabel` (core tweaks.ts).
 */
import type React from 'react';
import { BASE_CIVILIZATIONS } from '../../core/schema/civ5data';
import { COMPONENT_DEFS, kindNoun } from '../../core/registry';
import { AREA_PURPOSE, PURPOSES, type Purpose } from '../../core/schema/areaPurposes';
import { MOST_CHANGED_RULES, ruleIsLive, searchRulesRanked, ruleTitle } from '../../core/schema/ruleTopics';
import { allSettings } from '../../core/settings';
import { TWEAK_TARGETS, type TweakTargetInfo } from '../../core/schema/tweaks';
import { START_BY_ID, type Start } from '../../core/starts';
import { newTweak } from '../../core/factory';
import { freshFrom, startsWith } from '../../core/startFrom';
import { autoTweakName } from '../../core/schema/tweaks';
import { BUILDING_BY_TYPE } from '../../core/schema/catalog';
import { isNew, isTweak, type ModComponent, type NewKind, type TweakTarget } from '../../core/types';
import { existingItemChange } from './existingItemChange';
import { audioPlaces } from '../../core/art/audio';
import { purposes, type PackFile } from '../../core/packFiles';
import { assetKey } from '../../core/types';
import { EXAMPLE_PROJECTS, exampleParts } from '../../core/examples';
import { addStart } from './openStart';
import type { Action } from './state';
import { WORDS } from '../../core/vocabulary';
import { foldSearch, otherName } from './ui';
import { plainSigns, quotedName } from '../../core/format';

/** The words of the side list's Add button and the chooser's heading. */
export const ADD_TO_MOD = 'Add to your mod';
/** The chooser's fold of finished examples. */
export const START_FROM_EXAMPLE = 'Start from an example';

type Goal = NewKind | 'building.wonder';
export interface CreateChoice { goal: Goal; title: string; outcome: string; keywords?: string; purpose: Purpose }

/** A kind's line is the registry's, the one place that says what each kind is; a wonder is a building with a line of its own. */
const WONDER_LINE = 'A building only one city in the world can finish, such as the Pyramids';
const create = (goal: Goal, title: string, keywords?: string): CreateChoice =>
  ({ goal, title, outcome: `${goal === 'building.wonder' ? WONDER_LINE : COMPONENT_DEFS[goal].description}.`, ...(keywords ? { keywords } : {}), purpose: AREA_PURPOSE[goal === 'building.wonder' ? 'building' : goal] });

/** Everything you can create, in the order a beginner looks for it within each purpose. */
export const CREATE_CHOICES: CreateChoice[] = [
  create('building', 'Create a building', 'library ordinary per city'),
  create('building.wonder', 'Create a world wonder', 'stonehenge once worldwide one per world'),
  create('process', 'Create a city focus', 'process gold science Wealth Research convert production'),
  create('project', 'Create a project', 'Manhattan Project Apollo Program'),
  create('civilization', 'Create a civilization', 'civ nation city names spy names leader'),
  create('unit', 'Create a unit', 'warrior soldier'),
  create('unitCombat', 'Create a combat type', 'unit type combat class family group'),
  create('promotion', 'Create a promotion', 'experience earn starting bonus'),
  create('cityState', 'Create a city-state', 'minor civilization'),
  create('improvement', 'Create an improvement', 'mine terrain'),
  create('resource', 'Create a resource', 'bonus strategic luxury scatter map'),
  create('goodyHut', 'Create an ancient ruin reward', 'goody hut'),
  create('technology', 'Create a technology', 'tech tree'),
  create('era', 'Create an era', 'future information age timeline'),
  create('policy', 'Create a social policy', 'culture'),
  create('greatWork', 'Create a Great Work', 'music writing artifact archaeology book'),
  create('concept', 'Create a Civilopedia page', 'help article encyclopedia'),
  create('religion', 'Create a religion', 'faith Buddhism'),
  create('belief', 'Create a religious belief'),
  create('gameSpeed', 'Create a game speed', 'turns calendar'),
  create('handicap', 'Create a difficulty level', 'handicap AI'),
  create('victory', 'Create a victory', 'condition'),
  create('victoryAward', 'Create a victory points award', 'score'),
  create('resolution', 'Create a World Congress resolution', 'embargo'),
  create('leagueSession', 'Create a World Congress special session', 'United Nations meeting'),
  create('leagueName', 'Create a World Congress name', 'Assembly of Rome title meeting'),
  create('leagueProject', 'Create a World Congress project', "World’s Fair worlds fair international event"),
  create('leagueReward', 'Create a World Congress project reward', 'tier international event contributor prize'),
  create('aiLeaning', 'Create a leaning for computer players', 'AI personality computer players’ leaning'),
  create('otherModList', 'Add entries to another mod’s list', 'other mod list rows entries table options'),
  create('flavor', 'Create a goal for computer players', 'flavor flavour AI goal priority'),
];

/** The game's own kinds of item a change can edit (the rules have their own page). */
export const CHANGE_AREAS: TweakTargetInfo[] = TWEAK_TARGETS.filter((t) => t.target !== 'defines' && t.target !== 'postDefine');
export const purposeOfArea = (area: TweakTarget): Purpose => AREA_PURPOSE[area as keyof typeof AREA_PURPOSE];

/** A list grouped by purpose, in purpose order, leaving out empty groups. */
export function byPurpose<T>(items: readonly T[], purpose: (item: T) => Purpose): { purpose: Purpose; items: T[] }[] {
  return PURPOSES.map((p) => ({ purpose: p, items: items.filter((item) => purpose(item) === p) })).filter((g) => g.items.length);
}

export function startFor({ goal, title }: CreateChoice): Start {
  if (goal === 'civilization') return START_BY_ID['civ.new']!;
  if (goal === 'building.wonder') return { ...START_BY_ID[goal]!, field: 'name' };
  return { id: goal, title, kind: goal, field: goal === 'unit' ? 'row' : 'name' };
}

/** A leader is found by its civilization's name as well as its own (as the item picker shows it with names off). */
const leaderCiv = new Map(BASE_CIVILIZATIONS.map((c) => [c.leader, c.label]));

/** The label of one of the game's items, as the item pickers show it. */
function itemLabel(area: TweakTargetInfo, value: string, label: string, gameNames: boolean): string {
  if (area.target === 'leader' && !gameNames) return leaderCiv.get(value) ?? label.split(' — ')[0]!;
  return label;
}

/** One of the game's items: its name, and what its picker adds after a dash ("Rome's unique Swordsman"). */
export interface GameItem {
  area: TweakTargetInfo; value: string; label: string; detail: string; term: string; all: string;
  /** Its picker's heading over it ("Ancient era"). */
  group: string;
  /** Its game name, for a search ("UNIT_SCOUT"). */
  code: string;
}
let itemCache: { gameNames: boolean; items: GameItem[] } | undefined;
/** Every game item a change can edit, built on the first search. */
export function gameItems(gameNames: boolean): GameItem[] {
  if (itemCache?.gameNames === gameNames) return itemCache.items;
  const items = CHANGE_AREAS.flatMap((area) => area.groups.flatMap((group) => group.options.map((option) => {
    const full = itemLabel(area, option.value, option.label, gameNames);
    // The picker's extra words go under the name: after a dash ("Rome's unique Swordsman"), or a last bracket ("(Ancient)").
    const [head = full, ...rest] = full.split(' — ');
    // A number there is the name's own ("Bonus vs Cities (300)").
    const bracket = / \(([^()\d][^()]*)\)$/.exec(head);
    const label = bracket ? head.slice(0, bracket.index) : head;
    if (bracket) rest.unshift(bracket[1]!);
    const extra = area.target === 'leader' ? ' ' + option.label : '';
    return { area, group: group.label, code: foldSearch(option.value), value: option.value, label, detail: rest.join(' — '), term: foldSearch(label), all: foldSearch(`${full}${extra} ${otherName(option.value)}`) };
  })));
  itemCache = { gameNames, items };
  return items;
}

/** The kind a new item of this area is, when one may be based on this game row. */
export function basedOnKind(area: TweakTargetInfo, value: string): NewKind | undefined {
  const kind = area.target as string;
  if (!(kind in COMPONENT_DEFS) || kind === 'tweak') return undefined;
  const probe = COMPONENT_DEFS[kind as NewKind].create() as ModComponent;
  // One written fresh (a technology) starts from the game's own as far as it can (core/startFrom.ts).
  if (!('new' in probe.row) || typeof probe.row.new !== 'string') return freshFrom(kind, value) ? (kind as NewKind) : undefined;
  return (area.newTypes ?? area.types).has(value) ? (kind as NewKind) : undefined;
}

/**
 * Add a new item of `kind` based on the game's `value`, and open its name box. A building based on a wonder is a
 * wonder of the same reach, as the wonder start makes one.
 */
export function createBasedOn(dispatch: React.Dispatch<Action>, kind: NewKind, value: string): void {
  const start: Start = { id: kind, title: kind, kind, field: 'name', preset: () => {
    const fresh = freshFrom(kind, value);
    if (fresh) return [fresh];
    const made = { ...(COMPONENT_DEFS[kind].create() as ModComponent), row: { new: value } } as ModComponent;
    const wonder = BUILDING_BY_TYPE.get(value)?.kind;
    if (isNew(made, 'building') && (wonder === 'worldWonder' || wonder === 'nationalWonder')) {
      made.ext = { ...made.ext, availability: { mode: wonder === 'worldWonder' ? 'wonder' : 'national' } };
    }
    return [made];
  } };
  addStart(dispatch, start);
}

/** Open this mod's change of a game item, or add one: the same act from the chooser, its search and Look up the game. */
export function openItemChange(dispatch: React.Dispatch<Action>, components: readonly ModComponent[], area: TweakTarget,
  value: string, originId: string | undefined): void {
  const existing = existingItemChange(components, area, value, { originId });
  if (existing) dispatch({ type: 'select', selection: existing.id });
  else dispatch({ type: 'addComponent', component: { ...newTweak(autoTweakName(area, value)), area, row: { existing: value } } });
}

/** The kinds whose items read as things ("the Swordsman", "the Granary"); the rest as names ("Scouting I"). */
const THE = new Set<TweakTarget>(['unit', 'building', 'improvement', 'resource', 'project', 'process', 'specialist']);
const mostChanged = new Set(MOST_CHANGED_RULES.map((r) => r.name));

/** What one civilization can have of its own, as its Uniques tab adds it. */
const UNIQUE_KINDS = ['unit', 'building', 'improvement'] as const;
type UniqueKind = (typeof UNIQUE_KINDS)[number];

/** "Unique unit": one for each civilization of this mod; with none yet, the civilization it has to belong to. */
function uniqueResults(term: string, components: readonly ModComponent[]): Result[] {
  const civs = components.filter((c) => isNew(c, 'civilization'));
  const civChoice = CREATE_CHOICES.find((c) => c.goal === 'civilization')!;
  return UNIQUE_KINDS.flatMap((kind): Result[] => {
    const rank = rankOf(`unique ${kind}`, term) ?? rankOf(`unique ${kind}s`, term) ?? rankOf(`civilization ${kind}`, term);
    // Inside a word, or by the kind alone ("unit"): that is Create a unit.
    if (rank === null || rank > 1) return [];
    if (civs.length === 0) return [{ key: `unique:${kind}`, words: `Create a civilization to have a unique ${kind}`, note: `Then choose “Add a unique ${kind}” on its Uniques tab.`, rank, act: { create: civChoice } }];
    return civs.map((civ) => {
      const name = civ.name.trim() || 'your civilization';
      return { key: `unique:${kind}:${civ.id}`, words: `Create a unique ${kind} for ${name}`, note: `Only ${name} can ${kind === 'improvement' ? 'build it' : `build it, in place of the ${kind} it is based on`}.`, rank, act: { unique: { kind, civilization: civ.id } } };
    });
  });
}

/** One search result, phrased as what pressing it does. */
export interface Result {
  key: string;
  /** The action, as its button says it. */
  words: string;
  /** A line under it. */
  note?: string | undefined;
  rank: number;
  act: { create: CreateChoice } | { change: TweakTargetInfo } | { item: GameItem; basedOn?: NewKind } | { rule: string }
    | { unique: { kind: UniqueKind; civilization: string } } | { example: string } | { media: PackFile['purpose'] } | { recording: { kind: NewKind; field: string; title: string } };
}

/**
 * The uses of a file under Maps and media, found by search: each opens the page with that use
 * chosen. Era music is left out: probably silent, it is kept only for a file already set to it.
 */
const MEDIA_SEARCH: { purpose: PackFile['purpose']; note: string; keywords: string }[] = [
  { purpose: 'track', note: 'Music the game plays for a civilization, in peace or at war.', keywords: 'music soundtrack song sound audio recording civilization' },
  { purpose: 'unitSound', note: 'A recording for a sound your own unit model or leader scene plays.', keywords: 'sound audio recording voice attack unit model leader scene trigger' },
  { purpose: 'map', note: 'A World Builder map or a map script for the setup screen.', keywords: 'map script worldbuilder setup world lua' },
  { purpose: 'model', note: 'A unit’s or a building’s own 3D look.', keywords: '3d model art look graphics' },
  { purpose: 'scene', note: 'A leader’s own animated scene for diplomacy.', keywords: 'leader scene animated diplomacy' },
  { purpose: 'glyph', note: 'A small symbol shown in text, for a resource or religion.', keywords: 'icon symbol text font' },
  { purpose: 'building', note: 'A building’s own look in the city.', keywords: 'building art city look' },
];

let exampleNames: Map<string, string[]> | undefined;
/** The finished examples, by their name and by what is in them ("candy cane"). */
function exampleResults(term: string): Result[] {
  return EXAMPLE_PROJECTS.flatMap((example): Result[] => {
    exampleNames ??= new Map(EXAMPLE_PROJECTS.map((ex) => [ex.slug, [ex.title, ...exampleParts(ex.slug)!.components.map((c) => c.name)]]));
    const ranks = exampleNames.get(example.slug)!.map((name) => rankOf(name, term)).filter((r) => r !== null);
    const rank = ranks.length ? Math.min(...ranks) : foldSearch(`example ${example.summary}`).includes(term) ? 4.3 : null;
    return rank === null ? [] : [{ key: `example:${example.slug}`, words: `Add the example ${example.title}`, note: example.summary, rank: rank + 0.3, act: { example: example.slug } }];
  });
}

/**
 * The recordings a new item can have, found by search: each adds the item and opens its box. A
 * change to a game item's recordings is found by its area ("Change a game terrain…").
 */
const RECORDING_KINDS: readonly NewKind[] = ['civilization', 'unit', 'improvement', 'building', 'greatWork'];
const RECORDING_WORDS = 'sound music ambient ambience audio recording soundtrack';
function recordingResults(term: string): Result[] {
  const out: Result[] = [];
  for (const kind of RECORDING_KINDS) {
    const noun = kindNoun(kind);
    for (const slot of audioPlaces(kind)) {
      const words = `${slot.label} on a new ${noun}`;
      const rank = rankOf(slot.label, term) ?? (foldSearch(`${words} ${slot.hint} ${RECORDING_WORDS}`).includes(term) ? 4.2 : null);
      if (rank === null) continue;
      out.push({ key: `recording:${kind}:${slot.place}`, words: `Add a recording: ${words}`, note: slot.hint, rank: rank + 0.3,
        act: { recording: { kind, field: assetKey(slot.place), title: words } } });
    }
  }
  return out;
}

interface SettingChoice { words: string; label: string; act: { create: CreateChoice } | { change: TweakTargetInfo } }
let settingCache: SettingChoice[] | undefined;
/**
 * Every setting of the settings index (core/settings.ts) a search can name by its label, as "Building → Meltdown
 * chance": pressing it opens the chooser of its kind (a change area's game items, or a new item of a kind no change area
 * has). The global rules are found as rules, not here. One result per kind and label (a box a new item and a change
 * share is one). Built on the first search.
 */
function settingChoices(): SettingChoice[] {
  if (settingCache) return settingCache;
  const byWords = new Map<string, SettingChoice>();
  // The labels a change to a game item has, by area: a new item's setting opens the change chooser of its kind only when
  // a change has it too (a new civilization's "Background sound in diplomacy" is a game leader's
  // on a change, not a game civilization's), else the new item.
  const changeLabels = new Set(allSettings().filter((s) => s.kind === 'tweak').map((s) => `${s.area} ${s.label}`));
  for (const s of allSettings()) {
    if (s.area === 'defines' || !s.label.trim()) continue;
    const ofKind = s.kind === 'tweak' ? undefined : CHANGE_AREAS.find((a) => a.target === s.kind);
    const choice = CREATE_CHOICES.find((c) => c.goal === s.kind);
    const area = s.kind === 'tweak'
      ? CHANGE_AREAS.find((a) => a.target === s.area)
      : ofKind && (changeLabels.has(`${ofKind.target} ${s.label}`) || !choice) ? ofKind : undefined;
    const act: SettingChoice['act'] | undefined = area ? { change: area } : choice ? { create: choice } : undefined;
    if (!act) continue;
    // A setting that creates a new item says so ("New era → Music"): pressing it adds one.
    const kind = area ? area.label : `New ${kindNoun(s.kind as NewKind)}`;
    const words = `${kind} → ${s.label}`;
    if (!byWords.has(words)) byWords.set(words, { words, label: s.label, act });
  }
  settingCache = [...byWords.values()];
  return settingCache;
}

/** How well `term` (folded) matches `text`: 0 the whole of it, 1 its start, 2 a later word's start, 3 inside a word; null none. */
function rankOf(text: string, term: string): number | null {
  const folded = foldSearch(text);
  if (folded === term) return 0;
  if (folded.startsWith(term)) return 1;
  if (!folded.includes(term)) return null;
  for (const match of text.matchAll(/[\s,.;:()'’‘"“”\p{Pd}]+/gu)) {
    if (foldSearch(text.slice(match.index + match[0].length)).startsWith(term)) return 2;
  }
  return 3;
}

/**
 * Search kinds, game items, the uses of a file under Maps and media, a new item's recordings, the settings of items and
 * rule names together. Results come back best first: an exact name before a start, a start before a word inside, and
 * within a rank, what you can create, then the game's items (main kinds before the advanced ones), the Maps and media
 * uses and recordings; then the settings of items by their labels, then the rules.
 */
export function searchAdd(asked: string, components: readonly ModComponent[], gameNames: boolean): Result[] {
  const query = plainSigns(asked);
  const found = findAdd(query, components, gameNames);
  // Asked as "new religion", "custom unit" or "color": the thing itself, in the app's spelling.
  // Players say AI; the labels say computer players.
  if (/\bai\b/i.test(query)) {
    const best = new Map(found.map((r) => [r.key, r]));
    for (const said of ['computer players', 'computer players’']) {
      for (const r of searchAdd(query.replace(/\bai('s)?\b/gi, said), components, gameNames)) if (!best.has(r.key)) best.set(r.key, r);
    }
    return [...best.values()].sort((a, b) => a.rank - b.rank);
  }
  const plain = query.trim().replace(/^(an?|the|new|custom|add|create|make|my|own)\s+/i, '').replace(/^(an?|the|new|custom|own)\s+/i, '').replace(/\bcolor/gi, 'colour');
  if (plain === query.trim()) return found;
  // The words as typed win a tie, but not over a better match of the thing itself: "new unit" is Create a unit before a
  // promotion whose line happens to say "new unit".
  const best = new Map(found.map((r) => [r.key, r]));
  for (const r of findAdd(plain, components, gameNames)) if (r.rank < (best.get(r.key)?.rank ?? Infinity)) best.set(r.key, r);
  return [...best.values()].sort((a, b) => a.rank - b.rank);
}

/** "Change a game unit…"; a kind that has the word already says it once ("Change a game speed…"). */
const changeWords = (noun: string): string => `Change a ${noun.startsWith('game ') ? noun : `game ${noun}`}…`;

const isAdvanced = (area: TweakTargetInfo) => purposeOfArea(area.target) === 'Advanced' || area.target === 'concept';

/** Words of a sentence that name nothing to find. */
const FILLER = new Set(('a an the my our your his her its their this that these those of to in on at for from by with as and or so than then it is are be can could should would will '
  + 'i we you me he she they want like need how do does did what where when why which make makes making made add adding create creating change changing set setting let lets have has having '
  + 'get gets getting give gives giving new custom own another other more less much many most very really better best worse good bad bit all every each some any no not only just be being more please help way able thing things item items such something anything mod game civ').split(' '));
/** How people ask for a setting, and the word its label has. */
const MEANT: Readonly<Record<string, string>> = {
  strong: 'strength', stronger: 'strength', strongest: 'strength', weak: 'strength', weaker: 'strength', powerful: 'strength', power: 'strength', damage: 'strength', attack: 'strength',
  fast: 'moves', faster: 'moves', slow: 'moves', slower: 'moves', quick: 'moves', quicker: 'moves', speed: 'moves', movement: 'moves',
  cheap: 'cost', cheaper: 'cost', expensive: 'cost', price: 'cost', money: 'gold', cash: 'gold', rich: 'gold', richer: 'gold', happy: 'happiness', happier: 'happiness', unhappy: 'happiness',
  soldier: 'unit', soldiers: 'unit', army: 'unit', troop: 'unit', troops: 'unit', nation: 'civilization', country: 'civilization', religious: 'religion',
};

/** One of a word: "units", "cities", "luxuries". Short words and "…ss" stay ("gas", "happiness"). */
const one = (w: string) => (w.length < 4 || w.endsWith('ss') || !w.endsWith('s') ? w : w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.slice(0, -1));

/**
 * What a search written as a sentence comes closest to ("make units stronger"), for one that finds nothing as it is:
 * what holds the most of its telling words, best first. Empty when no word of it is known.
 */
export function searchAddByWords(query: string, components: readonly ModComponent[], gameNames: boolean): Result[] {
  const said = plainSigns(query).replace(/'s\b/g, '').split(/[^\p{L}\p{N}-]+/u).map(foldSearch).filter((w) => w.length > 1 && !FILLER.has(w));
  const words = [...new Set(said.map((w) => MEANT[w] ?? MEANT[one(w)] ?? one(w)))];
  if (words.length === 0 || (words.length === 1 && words[0] === foldSearch(query))) return [];
  const all = new Map<string, Result>();
  for (const w of words) for (const r of findAdd(w, components, gameNames)) if (!all.has(r.key)) all.set(r.key, r);
  const held = (r: Result) => { const text = foldSearch(`${r.words} ${r.note ?? ''}`); return words.filter((w) => text.includes(w)).length; };
  const scored = [...all.values()].map((r) => ({ r, held: held(r) }));
  const most = Math.max(0, ...scored.map((s) => s.held));
  // A setting that holds several of the words is what was meant ("Unit → Combat strength"), the plainest first. When each
  // word was found apart ("archers faster"), the thing named comes before the settings of everything. The pages and
  // computer players' moves few look for come last.
  const place = ({ r }: { r: Result }) => ('item' in r.act && isAdvanced(r.act.item.area) ? 10 : r.key.startsWith('setting:') ? (most > 1 ? -10 : 3) + r.words.length / 10 : 0) + r.rank;
  return most === 0 ? [] : scored.filter((s) => s.held === most).sort((a, b) => place(a) - place(b)).map((s) => s.r);
}

function findAdd(query: string, components: readonly ModComponent[], gameNames: boolean): Result[] {
  const term = foldSearch(query);
  if (term.length < 2) return [];
  const results: Result[] = [];
  for (const choice of CREATE_CHOICES) {
    const rank = rankOf(choice.title.replace(/^Create an? /, ''), term)
      ?? (foldSearch(`${choice.title} ${choice.outcome} ${choice.keywords ?? ''}`).includes(term) ? 4 : null);
    if (rank !== null) results.push({ key: 'create:' + choice.goal, words: choice.title, note: choice.outcome, rank, act: { create: choice } });
  }
  results.push(...uniqueResults(term, components));
  for (const area of CHANGE_AREAS) {
    const rank = rankOf(area.label, term) ?? (foldSearch(`${area.areaLabel} ${area.searchWords ?? ''}`).includes(term) ? 4 : null);
    // A kind whose name has a word starting with the search ("Kind of city-state" for "city-state") comes before the
    // game's items found the same way.
    if (rank !== null) results.push({ key: 'change:' + area.target, words: changeWords(area.noun), note: area.areaLabel, rank: (rank === 2 ? 1 : rank) + 0.5, act: { change: area } });
  }
  for (const item of gameItems(gameNames)) {
    if (!item.all.includes(term)) continue;
    const rank = (rankOf(item.label, term) ?? 3.6) + (isAdvanced(item.area) ? 0.8 : 0.1);
    const existing = existingItemChange(components.filter(isTweak), item.area.target, item.value, { originId: undefined });
    results.push({
      key: `item:${item.area.target}:${item.value}`,
      words: `Change the game’s ${item.label} (${item.area.label})`,
      note: [item.detail, existing && `Opens ${quotedName(existing.name)}, already in your mod.`].filter(Boolean).join('. ') || undefined,
      rank, act: { item },
    });
    const kind = basedOnKind(item.area, item.value);
    if (kind) {
      results.push({
        key: `new:${item.area.target}:${item.value}`,
        words: `Create a new ${item.area.noun} based on ${THE.has(item.area.target) ? 'the ' : ''}${item.label}`,
        note: freshFrom(kind, item.value) && startsWith(kind),
        rank: rank + 0.01, act: { item, basedOn: kind },
      });
    }
  }
  // A use of a file under Maps and media, and a new item's recording: ranked as kinds are.
  for (const m of MEDIA_SEARCH) {
    const label = purposes[m.purpose];
    const rank = rankOf(label, term) ?? (foldSearch(`${label} ${m.note} ${m.keywords}`).includes(term) ? 4 : null);
    if (rank !== null) results.push({ key: 'media:' + m.purpose, words: `Add a file to Maps and media: ${label}`, note: m.note, rank: rank + 0.2, act: { media: m.purpose } });
  }
  results.push(...recordingResults(term));
  results.push(...exampleResults(term));
  // A setting of an item, by its label: after the kinds that hold it, before the rules. One that creates a new item
  // ("New era → Music") comes after every kind and Maps and media use, even when its label is the whole search: "music"
  // must not start by creating an era.
  for (const setting of settingChoices()) {
    // One that changes nothing in the game is offered only to a search for its whole label, as such a rule is below.
    const dead = setting.label.endsWith(WORDS.noEffectTag);
    const at = rankOf(dead ? setting.label.slice(0, -WORDS.noEffectTag.length).trim() : setting.label, term);
    if (at === null || (dead && at !== 0)) continue;
    const rank = 'create' in setting.act ? 4.55 + at / 10 : at === 0 ? 0.7 : 4.5 + at / 10;
    // Where it leads: a new item says so in its words; a change opens the game's own items of the kind.
    const note = 'change' in setting.act ? `On one of the game’s own: you choose which ${setting.act.change.noun} to change.` : undefined;
    results.push({ key: 'setting:' + setting.words, words: setting.words, note, rank, act: setting.act });
  }
  for (const { rule, viaHint } of searchRulesRanked(query.normalize('NFKD').replace(/\p{M}/gu, '')) ?? []) {
    // A rule found only with the help of its hint is not offered here: this list shows titles alone, so
    // nothing would say why "city look" offered war rules whose hints say "a city" and "looks". The Game rules page's own
    // search still finds it, below every rule found by its title, game name or search words, with the hint shown.
    if (viaHint) continue;
    const title = ruleTitle(rule);
    // A rule that changes nothing is offered only to a search for it by its whole title (its "(no effect)" aside) or its
    // game name ("goal" listed 30 war-goal rules that do nothing). It stays on the Game rules
    // page, folded away.
    if (!ruleIsLive(rule.name) && rankOf(title.replace(/ \([^)]*\)$/, ''), term) !== 0 && foldSearch(rule.name) !== term) continue;
    // A rule comes after the kinds to create or change ("city-state" would find a hundred rules before the
    // kinds of city-state): a title that is the whole search first, one that starts or has a word starting with it
    // after the kinds that do, one found by other words after every kind. The rules "A few to start with" holds come first
    // among equals ("golden age" finds its length before its divisors); a rule that changes nothing a step later.
    const at = rankOf(title, term);
    const rank = (at === 0 ? 0 : at !== null ? 2.6 + at / 100 : 4.95) + (mostChanged.has(rule.name) ? -0.03 : 0.02) + (ruleIsLive(rule.name) ? 0 : 1);
    results.push({ key: 'rule:' + rule.name, words: `Set the rule: ${title}`, rank, act: { rule: rule.name } });
  }
  return results.sort((a, b) => a.rank - b.rank);
}
