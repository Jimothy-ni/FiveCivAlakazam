/**
 * The placed layout of every editor: per area and mode, its title, its tabs and, in each tab, its
 * slots in the order the editor shows them. One editor shell (src/renderer/src/editors/AreaEditor.tsx) draws every
 * area from it, with the shared renderers for the shared slots (a box over a column in its columnWords words, folds
 * of a table's groups, the lists the placement puts there, a text box, an image picker, the item's name and base) and
 * the registered hooks for the parts that stay bespoke (who can build it, an improvement's build
 * action, the technology grid, the era append, a civilization's colours, look and linked parts, global rules, a
 * change's "Whose land"). Each tab's `fields` (problem markers, "Go to", the reach checks) are derived from its
 * slots, so a box placed here is found where it is drawn.
 *
 * The style is that of the list placement (./listPlacement.ts, ./changeListPlacement.ts): data, no React. The lists of a tab
 * stay placed there (a `lists` slot draws what the placement puts on its tab, in its order). A change's layout is
 * built from its area (./tweaks.ts `TweakTargetInfo`), a cloned kind's from its row of {@link CLONED}, the other new
 * kinds' are written out below. Texts and images are checked against the area spec (./areas.ts) by
 * tests/editor-layout.test.tsx: every text and image of an area has its box, and no box is placed for one it lacks.
 * Browser-safe; no React.
 */

import { hintOfChange, joinHints } from '../hintParts';
import { SCATTER_FIELD } from '../resourceScatter';
import { PLURAL_NAME_FIELD } from '../pluralName';
import { BUILD_KEYS_FIELD, KEY_COLUMN_NAMES } from './tableFields/keyWords';
import type { ComponentKind, ModComponent, NewKind, TweakTarget } from '../types';
import { assetKey, helpTextColumn, isNew, textKey } from '../types';
import { TAB_NAMES, WORDS } from '../vocabulary';
import { OTHER_MOD_TABLE_KINDS } from '../otherModKinds';
import { CHANGE_TEXT_WORDS, changeHelpWords, changeIconWords, fieldLabel } from './fieldLabels';
import { AREA_KIND, CITIES_TAB, TWEAK_TARGETS, tweakExtraGroups, tweakOwnTabLabel, tweakTargetInfo } from './tweaks';
import { TABLE_FIELDS, columnGroupColumns } from './tableFields';
import { BUILDING_FOLDS, listFieldsOn, listPlaces, placedTableKeys, PARTS, type PlaceMode } from './listPlacement';
import { BUILDING_PLACEMENTS } from './civ5data';
import { PLACEMENT_COLUMN_FLAGS } from './tableFields/buildings';
import { WHOSE_LAND_COLUMNS } from './improvementData';
import { audioPlaces } from '../art/audio';
import { childTableSpec, childTablesFor, type ChildTableSpec } from './childTables';
import { areaAssets, areaSpec, areaTexts } from './areas';
import { DB_TABLE_COLUMNS } from './civ5db.generated';
import { CLONED_KINDS, cloneChildTables } from './cloneCoverage';
import { PROMOTION_LEVEL_UP_COLUMNS, PROMOTION_PREREQ_OR_COLUMNS } from './tableFields/promotions';
import { POLICY_PLACE_COLUMNS, POLICY_TABS } from './tableFields/policies';
import { BELIEF_KIND_COLUMNS, BELIEF_TABS } from './tableFields/beliefs';
import { HANDICAP_TABS } from './tableFields/handicaps';
import { PROJECT_TABS } from './tableFields/projects';
import { CITY_STATE_TABS } from './tableFields/cityStates';
import { GREAT_WORK_TABS } from './tableFields/greatWorks';
import { ERA_TABS } from './tableFields/eras';
import { TECH_TABS, WATER_COLUMNS } from './tableFields/technologies';
import { PROCESS_INTRO } from './processes';
import { CONCEPT_TABS } from './tableFields/concepts';
import { STRATEGY_TABS } from './tableFields/aiStrategies';
import { aroundRowColumns, NATURAL_WONDER_AROUND_GROUPS, NATURAL_WONDER_TABS } from './tableFields/naturalWonders';
import { VICTORY_AWARD_INTRO, VICTORY_INTRO } from './victories';
import { VICTORY_TABS } from './tableFields/victories';
import { LEAGUE_NAME_INTRO, LEAGUE_PROJECT_INTRO, LEAGUE_REWARD_INTRO, LEAGUE_SESSION_INTRO, RESOLUTION_INTRO } from './worldCongress';

/** One place in a tab. `t` says what it is; the shell has one renderer per kind of slot. */
export type Slot =
  /** The item's name (its identity), in a text box. */
  | { t: 'name'; label: string; hint?: string | undefined }
  /** "This name is plural", under the name of the kinds the game's sentences agree with (core/pluralName.ts). */
  | { t: 'plural'; label: string; hint?: string | undefined }
  /** The row a new item starts from ("Based on"), keyed `row`; its choices are the area's (the shell's, or a hook's `choices`). */
  | { t: 'basedOn'; label: string; hint?: string | undefined; choices?: string | undefined }
  /** "What it keeps": the lists copied from its base that no tab places, with "Start with no copied effects" (its hint, or a hook's). */
  | { t: 'keeps'; switchHint?: string | undefined; with?: string | undefined }
  /** Slots side by side. */
  | { t: 'row'; slots: readonly Slot[] }
  /** A heading over the slots after it. */
  | { t: 'heading'; text: string; level?: 2 | 3 | undefined }
  /**
   * One box over a column of the item's row (its `columns`), in the column's words (columnWords), its blank the base's
   * or the game's value. `with`: a hook giving the box more (a picker's choices, a blank of its own words).
   */
  | { t: 'box'; column: string; with?: string | undefined }
  /**
   * Groups of the area's table, one fold each (by group id), in the folds' frame. `hooks`: more inside a group's fold,
   * after its boxes; `lists`: the tab whose lists placed in a fold of the group's words follow its boxes (counted with them).
   */
  | { t: 'folds'; groups: readonly string[]; hooks?: Readonly<Record<string, string>> | undefined; lists?: string | undefined }
  /** The lists the placement puts on `tab` (and in `part`, a fold or part of it), in its order. `hooks`: lists drawn by a hook (it may hide the list). */
  | { t: 'lists'; tab: string; part?: string | undefined; hooks?: Readonly<Record<string, string>> | undefined; keys?: readonly string[] | undefined }
  /** Slots in the folds' frame (a tab of folded lists and notes); `dim`: a hook saying when they are shown dimmed (not read by the game now). */
  | { t: 'frame'; slots: readonly Slot[]; dim?: string | undefined }
  /** The boxes of one group of the area's table, in place. */
  | { t: 'group'; id: string }
  /**
   * A fold of slots, titled `title`, open when the item sets something it counts: a column of `groups`, or a key of
   * `keys` (a column or a list it edits). Its fields are its slots' and those it counts.
   */
  | { t: 'fold'; id: string; title: string; groups?: readonly string[] | undefined; keys?: readonly string[] | undefined; slots: readonly Slot[] }
  /** Slots shown while a hook says so (a building's wonder quote); its fields are always the slots'. */
  | { t: 'when'; hook: string; slots: readonly Slot[] }
  /** A text of the item (`texts`, by the column the game reads it from), keyed `texts.<column>` (boxKey); `of`: a linked edit's, as an image's. */
  | {
      t: 'text';
      column: string;
      of?: 'leader' | undefined;
      label: string;
      hint?: string | undefined;
      /** A one-line box (else a text area). */
      line?: boolean | undefined;
      rows?: number | undefined;
      /** What the blank shows: the item's name (without "The"), its name as an empire's ("Atlantis Empire"), or the game row's words (a change's new name). */
      placeholder?: 'name' | 'empire' | 'keepRow' | undefined;
    }
  /**
   * An image of the item (`assets`, by place), keyed `assets.<place>`; `of`: a linked edit's (a civilization's leader's
   * portrait, keyed `ext.leader.assets.<place>`). `named`: its buttons carry the box's words (a tab of several
   * pickers); `required`: not marked optional.
   */
  | { t: 'image'; place: string; label: string; hint?: string | undefined; of?: 'leader' | undefined; named?: boolean | undefined; required?: boolean | undefined }
  /** A plain disclosure of slots, open while a hook says (pictures that are set). */
  | { t: 'details'; title: string; open: string; slots: readonly Slot[] }
  /**
   * A bespoke part, registered by id in the renderer's hooks; `fields`: the keys it holds ("Go to"), beside any its
   * renderer adds; `words`: the names and texts of a linked edit it edits (a civilization's leader and ability), so
   * "What this mod does" and the settings index name them by its boxes' words as they do the item's own.
   */
  | { t: 'hook'; id: string; fields?: readonly string[] | undefined; words?: readonly LinkedWords[] | undefined };

/** A name or text of a linked edit (`ext.leader`, `ext.ability`) that a hook or a text slot edits, in its box's words. */
interface LinkedWords {
  of: 'leader' | 'ability';
  /** Its name (`name`), or one of its texts by the column the game reads it from. */
  part: 'name' | { text: string };
  /** The key of its box: its path (`ext.leader.name`, `ext.ability.texts.Description`). */
  key: string;
  label: string;
  hint?: string | undefined;
  /** Its box is one of one line. */
  line?: boolean | undefined;
}

/** The key of a box slot ("Go to", a tab's fields): what it edits in the item edit (types.ts `textKey`). */
export function boxKey(s: Extract<Slot, { t: 'basedOn' } | { t: 'text' } | { t: 'image' }>): string {
  if (s.t === 'basedOn') return 'row';
  if (s.t === 'text') return s.of ? `ext.${s.of}.${textKey(s.column)}` : textKey(s.column);
  return s.of ? `ext.${s.of}.${assetKey(s.place)}` : assetKey(s.place);
}

/** A tab the editor writes itself (merged with its table's goal tabs of the same id). */
interface PlacedTab {
  id: string;
  label: string;
  slots: readonly Slot[];
}

/** How the editor's own tabs meet its table's goal tabs (the renderer's withGoalTabs). */
interface GoalTabs {
  /** A new item's own boxes (ownBoxColumns) are its controls wherever placed, never "a setting with no box". */
  ownBoxes?: boolean | undefined;
  /** Columns with a box elsewhere in the editor, so never offered twice. */
  exclude?: readonly string[] | undefined;
  /** Of those, the ones offered again while the item holds a value for them (an older file's), so it can be cleared. */
  excludeUnlessSet?: readonly string[] | undefined;
  /** Groups (by id) shown before a merged tab's own slots. */
  groupsFirst?: readonly string[] | undefined;
  /** Goal tabs folded into "More settings". */
  intoMore?: readonly string[] | undefined;
  /** A change's own groups (tweakExtraGroups) in front of the table's. */
  extra?: boolean | undefined;
  /** Slots inside a group's fold, after its boxes, by group id (an era's music lists). */
  inGroups?: Readonly<Record<string, readonly Slot[]>> | undefined;
  /** No goal tabs: its tabs are all its own (a civilization, three linked edits). */
  off?: boolean | undefined;
  /** Basics first, whatever the table's own tab order (a change). */
  basicsFirst?: boolean | undefined;
}

export interface AreaLayout {
  area: NewKind | TweakTarget;
  mode: PlaceMode;
  /** The component kind whose words (fieldLabels) the area's boxes use. */
  kind: ComponentKind;
  /** The table of its row (undefined for the global rules). */
  table: string | undefined;
  title: string;
  /** The opening words: plain text, or a hook's. A new item's game name follows them. */
  intro: { text: string } | { hook: string };
  /** Above the tabs (a change's area, row and name). */
  before?: string | undefined;
  /** A blank box means the game's default, not the base's value (an item based on no row: a technology). */
  noBase?: boolean | undefined;
  tabs: readonly PlacedTab[];
  goal: GoalTabs;
}

// ---------------------------------------------------------------- words

/** The words of a box of a kind by its key (fieldLabels), or the key itself. */
const L = (kind: ComponentKind, key: string) => fieldLabel(kind, key) ?? { label: key };

/** A text slot of a new item, in its kind's words for its box. */
function text(kind: ComponentKind, column: string, more: Partial<Extract<Slot, { t: 'text' }>> = {}): Slot {
  const w = L(kind, more.of ? `ext.${more.of}.${textKey(column)}` : textKey(column));
  return { t: 'text', column, label: w.label, hint: w.hint, ...more };
}

/** The icon picker of a new item, in its kind's words. */
function icon(kind: ComponentKind, more: Partial<Extract<Slot, { t: 'image' }>> = {}): Slot {
  const w = L(kind, assetKey('icon'));
  return { t: 'image', place: 'icon', label: w.label, hint: w.hint, ...more };
}

/** A change's own icons (areas.ts `changeIcons`): its icon, a civilization's symbol, a policy's adopted icon, a unit's map flag, each named (a tab may hold several pickers). */
function changeIconSlots(area: TweakTarget, pickers: readonly Slot[] = []): Slot[] {
  const places = areaAssets(area, 'existing').filter((a) => a.icon);
  if (places.length === 0) return [];
  return [
    heading(places.length > 1 ? 'Icons' : changeIconWords(area, 'icon').label),
    // The picks of another game item's picture, beside the images they give way to (5CAM cannot draw
    // the game's own pictures, so the pick is a name; together, each says what it does).
    ...pickers,
    ...places.map((a): Slot => {
      const w = changeIconWords(area, a.place);
      // The size the game shows it at, at most (AreaIcon.shows): smaller is enlarged, and validation warns.
      const size = `Ideally ${a.icon!.shows}×${a.icon!.shows} or more.\nThe game never shows it larger than that.`;
      return { t: 'image', place: a.place, label: w.label, hint: joinHints(w.hint, size), named: true };
    }),
  ];
}

/** A change's picks of another game item's picture (tweaks.ts columnSets): drawn with its icons. */
const PICTURE_PICKS: ReadonlySet<string> = new Set(['gamePicture', 'gameFlag', 'buttonPicture']);

/**
 * Areas whose own pictures go inside the fold of the game's picks, after them (the game's pick first,
 * then a picture of one's own, whose hint says it is used instead of the one picked above; one heading, the fold's), by
 * the id of that fold (tweakExtraGroups). An influence level's own bar goes in the fold of each side: only the side the
 * level fills is drawn (tableFields.ts groupFolds), so it is shown once.
 */
const CHANGE_PICTURE_FOLDS: Partial<Record<TweakTarget, Readonly<Record<string, readonly string[]>>>> = {
  greatWorkSlot: { 'tweak-slot-pictures': ['slotFilled', 'slotEmpty'] },
  cityStateKind: { 'tweak-kind-pictures': ['kindIcon', 'kindTitle', 'kindBackground'] },
  cityStateStatus: { 'tweak-status-look': ['statusIcon'], 'tweak-status-right': ['statusBar'], 'tweak-status-left': ['statusBar'] },
  victory: { 'tweak-victory-look': ['victoryPicture'] },
  leagueSession: { 'tweak-session-look': ['sessionSplash'] },
  leagueProject: { 'tweak-project-look': ['projectSplash'] },
};

/** A change's own picture at `place`, in the change's words (fieldLabels, tweak). */
function changePicture(place: string): Slot {
  const w = L('tweak', assetKey(place));
  return { t: 'image', place, label: w.label, hint: w.hint, named: true };
}

/** The slots each fold of an area's game picks holds after them: its own pictures ({@link CHANGE_PICTURE_FOLDS}). */
function changePictureFolds(area: TweakTarget): Record<string, Slot[]> | undefined {
  const folds = CHANGE_PICTURE_FOLDS[area];
  return folds ? Object.fromEntries(Object.entries(folds).map(([id, places]) => [id, places.map(changePicture)])) : undefined;
}

/**
 * What a change draws inside its table's group folds: the pictures of a game item placed with its picks
 * (CHANGE_PICTURE_FOLDS), and its lists placed in a part named as one of its table's groups (a game era's music lists,
 * in "Music and look", as a new era has them).
 */
function changeInGroups(area: TweakTarget, table: string, listHooks: Readonly<Record<string, string>> | undefined): Record<string, Slot[]> | undefined {
  const out: Record<string, Slot[]> = { ...(changePictureFolds(area) ?? {}) };
  const groups = TABLE_FIELDS[table]?.groups ?? [];
  for (const p of listPlaces(area, 'change')) {
    const g = p.part ? groups.find((x) => x.label === p.part) : undefined;
    if (!g || (out[g.id] ?? []).some((s) => s.t === 'lists' && s.part === p.part && s.tab === p.tab)) continue;
    out[g.id] = [...(out[g.id] ?? []), lists(p.tab, { part: p.part, ...(listHooks ? { hooks: { ...listHooks } } : {}) })];
  }
  return Object.keys(out).length ? out : undefined;
}

/** A change's own pictures other than a wonder's (a game civilization's map and Dawn of Man pictures, a game leader's scene). */
function changePictures(area: TweakTarget): Slot[] {
  // Those in the folds of the game's picks are placed there (CHANGE_PICTURE_FOLDS).
  if (CHANGE_PICTURE_FOLDS[area]) return [];
  const places = areaAssets(area, 'existing').filter((a) => a.place !== 'wonderSplash' && !a.icon);
  if (places.length === 0) return [];
  return [
    heading(places.length > 1 ? 'Pictures' : 'Picture'),
    ...places.map((a) => changePicture(a.place)),
  ];
}

/** The wonder picture of a new building or a change to a game wonder, in its kind's words (fieldLabels). */
function wonderPicture(kind: 'building' | 'tweak'): Slot {
  const w = L(kind, assetKey('wonderSplash'));
  return { t: 'image', place: 'wonderSplash', label: w.label, hint: w.hint, named: true };
}

/** The name box of a new item, in its kind's words. */
function name(kind: ComponentKind, label?: string): Slot {
  const w = L(kind, 'name');
  return { t: 'name', label: label ?? w.label, hint: label ? undefined : w.hint };
}

/** The tick box under a new item's name that marks it as a plural, in its kind's words. */
function plural(kind: ComponentKind): Slot {
  return { t: 'plural', ...L(kind, PLURAL_NAME_FIELD) };
}

/** The "Based on" picker of a new item, in its kind's words. */
function basedOn(kind: ComponentKind, label?: string): Slot {
  const w = L(kind, 'row');
  return { t: 'basedOn', label: label ?? w.label, hint: w.hint };
}

const hook = (id: string, ...fields: string[]): Slot => ({ t: 'hook', id, ...(fields.length ? { fields } : {}) });

/** A linked edit's name or text, in the civilization's words for its box (keyed by its path). */
function linked(of: LinkedWords['of'], part: LinkedWords['part']): LinkedWords {
  const key = part === 'name' ? `ext.${of}.name` : `ext.${of}.${textKey(part.text)}`;
  const w = L('civilization', key);
  return { of, part, key, label: w.label, hint: w.hint };
}
const lists = (tab: string, more: Partial<Extract<Slot, { t: 'lists' }>> = {}): Slot => ({ t: 'lists', tab, ...more });
const row = (...slots: Slot[]): Slot => ({ t: 'row', slots });
const frame = (...slots: Slot[]): Slot => ({ t: 'frame', slots });
const heading = (t: string, level?: 2 | 3): Slot => ({ t: 'heading', text: t, ...(level ? { level } : {}) });
const box = (column: string, more?: string): Slot => ({ t: 'box', column, ...(more ? { with: more } : {}) });
const folds = (groups: string[], more: { hooks?: Record<string, string>; lists?: string } = {}): Slot => ({ t: 'folds', groups, ...more });

// ---------------------------------------------------------------- cloned kinds

/** A cloned kind's own part of its layout: what it adds to the shared one (name, Based on, what it keeps, texts, icon). */
interface ClonedRow {
  /** Its opening words, when it needs more than "A new …, based on the one you pick and then changed here.": a hook's id. */
  intro?: string | undefined;
  /** Its opening words as text (from core, one source for the editor and the checks), instead of a hook. */
  introText?: string | undefined;
  /** Its name box's words, when its name is more than a name (a congress name's words and blanks): fieldLabels `name`. */
  nameWords?: boolean | undefined;
  /** Texts beside help, encyclopedia and adjective, in the order shown (a victory's Hall of Fame line): their words are fieldLabels `texts.<column>`. */
  moreTexts?: readonly string[] | undefined;
  /** The hook under name, Based on and what it keeps on Basics, and the keys it holds. */
  basics?: { hook: string; fields: readonly string[] } | undefined;
  /** The hook between the name and Based on (a belief's kind, which narrows Based on), and its keys. */
  aboveBasedOn?: { hook: string; fields: readonly string[] } | undefined;
  /** The lists placed on Basics, after its hook (a project's AI wishes). */
  basicsLists?: Slot | undefined;
  /** A hook narrowing the Based on choices. */
  choices?: string | undefined;
  /** Its tabs after Basics: each a list of slots. */
  tabs?: readonly PlacedTab[] | undefined;
  groupsFirst?: readonly string[] | undefined;
  /** Its texts in a "Text and art" tab of their own; the words of its help, encyclopedia and adjective boxes. */
  text?: { tab?: boolean; help?: { label: string; hint?: string | undefined }; pedia?: { label: string; hint?: string | undefined }; adjective?: { label: string; hint?: string | undefined } } | undefined;
  switchHint?: string | undefined;
}

/** A tab of the lists the placement puts on it. */
const listTab = (id: string, label: string, more: Partial<Extract<Slot, { t: 'lists' }>> = {}, framed = false): PlacedTab => ({ id, label, slots: [framed ? frame(lists(id, more)) : lists(id, more)] });

/** The cloned kinds' own parts. */
function clonedRows(): Record<string, ClonedRow> {
  const cs = (k: string) => L('cityState', k);
  return {
    promotion: {
      basics: { hook: 'promotion.basics', fields: [...PROMOTION_LEVEL_UP_COLUMNS, 'UnitPromotions_UnitCombats', 'usedBy'] },
      // The Combat tab's lists (bonuses against unit types and on terrain), one fold each, after the plain strength boxes.
      tabs: [listTab('combat', 'Combat', {}, true)],
      groupsFirst: ['strength'],
    },
    policy: {
      basics: { hook: 'policy.basics', fields: [...POLICY_PLACE_COLUMNS, ...listFieldsOn('policy', 'new', POLICY_TABS.basics)] },
      choices: 'policy.choices',
      tabs: [listTab(POLICY_TABS.gives, 'What it gives', { hooks: { Policy_Flavors: 'policy.flavours' } }, true), listTab(POLICY_TABS.rare, 'More settings', { hooks: { Policy_Flavors: 'policy.flavours' } }, true)],
      text: { tab: true, help: { label: 'Help text', hint: 'What the policy does, shown in its tooltip. Describe every effect: players see only this text.' } },
      switchHint: 'On: it starts with none of the effect lists of the policy it is based on, only its place, its own values in the boxes and how much computer players want it. Add effects under What it gives.',
    },
    belief: {
      aboveBasedOn: { hook: 'belief.kind', fields: ['beliefType', ...BELIEF_KIND_COLUMNS] },
      choices: 'belief.choices',
      tabs: [listTab(BELIEF_TABS.gives, 'What it gives', {}, true), listTab(BELIEF_TABS.faith, 'Faith purchases', {}, true)],
      text: {
        help: { label: 'What it does (shown to players)', hint: 'Players see this on the religion screen: say what it does. For example: +1 Faith from Shrines and Temples.' },
      },
      switchHint: 'On: it starts with none of the effect lists of the belief it is based on; its own values in the boxes stay. Add effects under What it gives.',
    },
    gameSpeed: {
      // "Overall speed", the calendar, then the pacing percents (the `pace` group, drawn by the hook).
      basics: { hook: 'gameSpeed.basics', fields: ['overallSpeed', 'GameSpeed_Turns', ...groupColumns('GameSpeeds', 'pace')] },
    },
    handicap: {
      basics: { hook: 'handicap.copyAi', fields: ['copyAi'] },
      tabs: [listTab(HANDICAP_TABS.you, 'You', { hooks: { HandicapInfo_Goodies: 'handicap.goodies' } }), listTab(HANDICAP_TABS.ai, 'Computer players', { hooks: { HandicapInfo_Goodies: 'handicap.goodies' } })],
      switchHint: 'On: it starts with none of the ancient ruin rewards and free technologies of the difficulty it is based on. Add them under You and Computer players.',
    },
    project: {
      intro: 'project.intro',
      basicsLists: frame(lists(PROJECT_TABS.basics, { hooks: { Project_Flavors: 'project.flavours' } })),
      tabs: [
        { id: PROJECT_TABS.who, label: 'Who can build it', slots: [hook('project.victoryNote'), lists(PROJECT_TABS.who)] },
        { id: PROJECT_TABS.gives, label: 'What it gives', slots: [hook('project.neededBy')] },
      ],
      groupsFirst: ['limits', 'needs'],
      text: { help: L('project', textKey('Help')) },
      switchHint: 'On: it starts with none of the projects and resources the project it is based on needs; how much computer players want it stays. Add needs under Who can build it.',
    },
    // A city focus. Its share of production on Basics, its AI wishes folded under it.
    process: {
      introText: PROCESS_INTRO,
      basicsLists: frame(lists('basics')),
      text: { help: L('process', textKey('Help')) },
      switchHint: 'On: it starts with none of the share of production the city focus it is based on turns into a yield; how much computer players want it stays. Choose a share under “Turns this share of production (%) into”.',
    },
    // docs/reference/game-code/ruins-victories-congress.md Parts A and B.
    unitCombat: {
      introText:
        'A new kind of unit, like Melee or Mounted.\nA unit’s type decides which promotions it can take and which bonuses reach it: give a unit this type under its Type and role tab, then aim bonuses at it from a building, policy, unique ability or promotion (“+25% against …”). Nothing aimed at the type it is based on reaches it.',
      basicsLists: lists('basics'),
    },
    goodyHut: {
      introText:
        'A new reward a unit can find in ancient ruins. Give it one kind of reward (gold, culture, a unit, a map …).\nWhen a unit enters a ruin, the game picks one reward at random among those its player’s difficulty level lists that can be given there. Faith towards a pantheon or a Great Prophet is given without the game’s other checks, so do not mix it with another kind.',
      basicsLists: lists('basics'),
      text: { help: L('goodyHut', textKey('Description')) },
    },
    // docs/reference/game-code/ruins-victories-congress.md: victories and the World Congress. Their boxes
    // are their tables' goal groups; a victory's lists are on its "What a team needs" and "Victory points" tabs.
    victory: {
      introText: VICTORY_INTRO,
      moreTexts: ['VictoryStatement'],
      // Its conditions' group first, then the counts its lists ask for; its awards on a tab of their own.
      tabs: [
        { id: VICTORY_TABS.needs, label: 'What a team needs', slots: [lists(VICTORY_TABS.needs)] },
        { id: VICTORY_TABS.points, label: 'Victory points', slots: [lists(VICTORY_TABS.points)] },
      ],
      groupsFirst: ['conditions'],
      switchHint: 'On: it starts with none of the lists of the victory it is based on (the Science victory’s spaceship parts); its conditions stay.',
    },
    resolution: { introText: RESOLUTION_INTRO, text: { help: L('resolution', textKey('Help')) } },
    leagueSession: { introText: LEAGUE_SESSION_INTRO, text: { help: L('leagueSession', textKey('Help')) } },
    leagueName: { introText: LEAGUE_NAME_INTRO, nameWords: true },
    leagueProject: { introText: LEAGUE_PROJECT_INTRO, text: { help: L('leagueProject', textKey('Help')) } },
    leagueReward: { introText: LEAGUE_REWARD_INTRO, text: { help: L('leagueReward', textKey('Help')) } },
    cityState: {
      intro: 'cityState.intro',
      // Its city look: one pick over its three ArtStyle columns, as a change to a game city-state has it.
      basics: { hook: 'cityState.cityLook', fields: ['cityLook'] },
      // Its AI priorities' list field offers the usual rows of its kind (a note with "Use these").
      tabs: [listTab(CITY_STATE_TABS.names, 'City names'), listTab(CITY_STATE_TABS.ai, 'Goals')],
      text: {
        pedia: { label: cs('texts.Civilopedia').label, hint: joinHints(cs('texts.Civilopedia').hint, 'Empty: no history there.') },
        adjective: { label: cs('texts.Adjective').label, hint: joinHints(cs('texts.Adjective').hint, 'Empty: its name.') },
      },
    },
  };
}

/** A cloned kind's layout: its name and Based on, what it keeps, its own part, its texts and icon (those of its area spec). */
function clonedLayout(area: NewKind): AreaLayout {
  const info = tweakTargetInfo(area as TweakTarget);
  const own = clonedRows()[area] ?? {};
  const texts = areaTexts(area, 'new');
  const has = (column: string) => texts.some((t) => t.column === column);
  const helpColumn = helpTextColumn(area);
  const words = own.text ?? {};
  const textSlots: Slot[] = [
    ...(own.moreTexts ?? []).filter(has).map((column) => {
      const w = fieldLabel(area, textKey(column));
      return { t: 'text', column, label: w?.label ?? column, hint: w?.hint, line: true } as Slot;
    }),
    ...(has('Adjective') ? [{ t: 'text', column: 'Adjective', label: words.adjective?.label ?? 'Adjective', hint: words.adjective?.hint, line: true, placeholder: 'name' } as Slot] : []),
    ...(has(helpColumn) ? [{ t: 'text', column: helpColumn, label: words.help?.label ?? 'Help text', hint: words.help?.hint ?? 'Shown in the in-game tooltip.' } as Slot] : []),
    ...(has('Civilopedia')
      ? [{ t: 'text', column: 'Civilopedia', label: words.pedia?.label ?? 'Civilopedia text', hint: words.pedia?.hint ?? 'The longer entry in the Civilopedia.' } as Slot]
      : []),
  ];
  // Its icon, and any other picture its area has (a World Congress session's or project's), in their words.
  const places = areaAssets(area, 'new').map((a) => a.place);
  // Two pictures on one tab: each picker's buttons carry its own name ("Import Icon", "Import Picture when finished").
  const named = places.length > 1 ? { named: true } : {};
  const placeSlot = (place: string): Slot => {
    const w = fieldLabel(area, assetKey(place));
    return place === 'icon' && !w
      ? { t: 'image', place: 'icon', label: 'Icon', hint: `Square PNG. Leave it empty to keep the icon of the ${info.noun} it is based on.`, ...named }
      : { t: 'image', place, label: w?.label ?? place, hint: w?.hint, ...named };
  };
  const artSlots: Slot[] = places.length > 0 ? [heading('Art'), ...places.map(placeSlot)] : [];
  const textPart = [...(!words.tab && textSlots.length > 0 ? [heading('Text')] : []), ...textSlots, ...artSlots];
  const ownName = own.nameWords ? fieldLabel(area, 'name') : undefined;
  const nameSlot: Slot = ownName ? { t: 'name', label: ownName.label, hint: ownName.hint } : { t: 'name', label: `${info.label} name` };
  const basedOnSlot: Slot = {
    t: 'basedOn',
    label: fieldLabel(area, 'row')?.label ?? WORDS.basedOn,
    hint:
      fieldLabel(area, 'row')?.hint ??
      `Your new ${info.noun} starts as this one, effects included. Change what you want below; an empty box keeps its value. One from an expansion or DLC works only for players who own it.`,
    choices: own.choices,
  };
  const basics: Slot[] = [
    ...(own.aboveBasedOn ? [nameSlot, hook(own.aboveBasedOn.hook, ...own.aboveBasedOn.fields), basedOnSlot] : [row(nameSlot, basedOnSlot)]),
    { t: 'keeps', switchHint: own.switchHint },
    ...(own.basics ? [hook(own.basics.hook, ...own.basics.fields)] : []),
    ...(own.basicsLists ? [own.basicsLists] : []),
    ...(words.tab ? [] : textPart),
  ];
  return {
    area,
    mode: 'new',
    kind: area,
    table: info.table,
    title: info.label,
    intro: own.intro ? { hook: own.intro } : { text: own.introText ?? `A new ${info.noun}, based on the one you pick and then changed here.` },
    tabs: [{ id: 'basics', label: TAB_NAMES.basics, slots: basics }, ...(own.tabs ?? []), ...(words.tab ? [{ id: 'text', label: TAB_NAMES.text, slots: textPart }] : [])],
    goal: { exclude: [...(own.basics?.fields ?? []), ...(own.aboveBasedOn?.fields ?? [])], groupsFirst: own.groupsFirst },
  };
}

// ---------------------------------------------------------------- changes

/** A change's layout, from its area: the stat boxes, lists, picks over several columns and texts, on the tabs they name. */
function changeLayout(area: TweakTarget): AreaLayout {
  const intro = {
    text: 'Change something that is already in the game: make the Warrior stronger, the Pyramids cheaper, or golden ages longer. Your change applies to every player in a game started with this mod. Leave a box empty to keep the game’s value.',
  };
  const base = { area, mode: 'change' as const, kind: 'tweak' as const, title: 'Change something already in the game', intro, before: 'tweak.target' };
  if (area === 'defines') return { ...base, table: undefined, tabs: [{ id: 'rules', label: 'Rules', slots: [hook('tweak.strayLists'), hook('tweak.rules', 'ext.ruleFilter')] }], goal: {} };
  const info = tweakTargetInfo(area);
  const kind = AREA_KIND[area];
  const prereq = area === 'promotion' ? PROMOTION_PREREQ_OR_COLUMNS : [];
  const sets = info.columnSets ?? [];
  const texts: Slot[] = [
    ...(info.textColumn ? [{ t: 'text', column: info.textColumn, label: (info.textWords?.name ?? CHANGE_TEXT_WORDS.name).label, hint: info.nameHint ?? (info.textWords?.name ?? CHANGE_TEXT_WORDS.name).hint, line: true, placeholder: 'keepRow' } as Slot] : []),
    ...(info.textColumns ?? []).filter((t) => !t.tab || t.tab === 'basics').map((t): Slot => textColumnSlot(t)),
    ...(info.helpColumn ? [{ t: 'text', column: info.helpColumn, label: changeHelpWords(info).label, hint: changeHelpWords(info).hint, rows: info.paragraphs?.includes(info.helpColumn) ? 8 : 3 } as Slot] : []),
  ];
  function textColumnSlot(t: NonNullable<typeof info.textColumns>[number]): Slot {
    // The same box and words as the area's own editor (a new city-state's adjective and history); a hint of its own where the new item's speaks of its blank.
    const shared = (kind && fieldLabel(kind, textKey(t.column))) || { label: t.column };
    // Words of the area's own (a screen control's help when it cannot be used) are said as they are.
    if (t.label) return { t: 'text', column: t.column, label: t.label, hint: t.hint, ...(t.long ? { rows: 3 } : { line: true }) };
    const hint = t.hint ?? shared.hint;
    return { t: 'text', column: t.column, label: shared.label, hint: hint ? hintOfChange(hint) : undefined, ...(t.long ? { rows: 3 } : { line: true }) };
  }
  const isText = (s: Slot, column: string | null | undefined) => s.t === 'text' && s.column === column;
  // The picks of another game item's picture go with its icons, where it has a place for its own.
  const iconPickers: Slot[] = areaAssets(area, 'existing').some((a) => a.icon)
    ? sets.filter((s) => s.tab === 'basics' && PICTURE_PICKS.has(s.field)).map((s) => hook(`tweak.set.${s.field}`, s.field))
    : [];
  const basicsSlots: Slot[] = [
    // Rows of tables its area does not write, with Remove (a hand edit); drawn only while it holds some.
    hook('tweak.strayLists'),
    ...(info.quickFields.length > 0 ? [heading(info.statsHeading ?? 'Stats'), row(...info.quickFields.map((q) => box(q.column))), ...(info.helpColumn && !info.textWords?.help ? [hook('tweak.statsNote')] : [])] : []),
    lists('basics', info.listHooks ? { hooks: { ...info.listHooks } } : {}),
    ...(prereq.length > 0 ? [hook('tweak.prereqOr', ...prereq)] : []),
    ...sets.filter((s) => s.tab === 'basics' && !(iconPickers.length > 0 && PICTURE_PICKS.has(s.field))).map((s) => hook(`tweak.set.${s.field}`, s.field)),
    // Its name first, then its other words, then its description, as a new one of the kind has them.
    ...texts.filter((t) => isText(t, info.textColumn)),
    ...texts.filter((t) => !isText(t, info.textColumn) && !isText(t, info.helpColumn)),
    ...texts.filter((t) => isText(t, info.helpColumn)),
    // Its own icons (areas.ts `changeIcons`), from the columns of its table.
    ...changeIconSlots(area, iconPickers),
    // A game wonder's picture when it is finished, and the corner of it that stays in view (art/pictures.ts).
    ...(area === 'building' ? [{ t: 'when', hook: 'tweak.wonderPicture', slots: [heading('Wonder picture'), wonderPicture('tweak'), { t: 'group', id: 'wonderPicture' }] } as Slot] : []),
    // A game civilization's or leader's own pictures (art/pictures.ts), in the change's words (fieldLabels, tweak).
    ...changePictures(area),
    // Its own background sound on the map (a terrain, a feature or natural wonder, an improvement).
    ...(audioPlaces(area, 'existing').length > 0 ? [heading('Sound'), hook('recordings')] : []),
  ];
  // The tabs it writes itself: Basics, the tabs of its picks over several columns, then those its lists are on.
  const tabs = new Map<string, Slot[]>([['basics', basicsSlots]]);
  // Where a new map places a natural wonder: the tiles around it, a fold per kind of neighbour, its "Looks at" switch
  // first, then a row per tile kind ("needs at least … · limits to at most …"), dimmed while the switch is off.
  const around = area === 'naturalWonder' ? naturalWonderAround() : undefined;
  const add = (tab: string, slots: Slot[]) => tabs.set(tab, [...(tabs.get(tab) ?? []), ...slots]);
  if (around) for (const [tab, slots] of around.tabs) add(tab, slots);
  for (const tab of [...new Set(sets.map((s) => s.tab))].filter((t) => t !== 'basics')) add(tab, sets.filter((s) => s.tab === tab).map((s) => hook(`tweak.set.${s.field}`, s.field)));
  // Boxes a hook gives more, on their group's tab (before its lists), and the area's own parts after them.
  const boxHooks = Object.entries(info.boxHooks ?? {});
  const groupTab = (column: string) => TABLE_FIELDS[info.table]?.groups.find((g) => columnGroupColumns([g]).includes(column))?.tab ?? 'basics';
  for (const [column, id] of boxHooks) add(groupTab(column), [box(column, id)]);
  for (const tab of [...new Set(listPlaces(area, 'change').map((p) => p.tab))].filter((t) => t !== 'basics')) add(tab, [lists(tab, info.listHooks ? { hooks: { ...info.listHooks } } : {})]);
  // A tab its own groups name that its table's tabs do not (a key's "Keyboard", keyboard shortcuts as one feature): a tab
  // of its own, so the groups are not folded into "More settings" where a beginner would not look for a key.
  const tableTabs = new Set((TABLE_FIELDS[info.table]?.tabs ?? []).map((t) => t.id));
  for (const g of tweakExtraGroups(area)) if (g.tab && g.tab !== 'basics' && !tableTabs.has(g.tab) && !tabs.has(g.tab)) tabs.set(g.tab, []);
  // Texts placed on a tab of their own (a strategy's advice, on its advisor tab).
  for (const t of (info.textColumns ?? []).filter((x) => x.tab && x.tab !== 'basics')) add(t.tab!, [textColumnSlot(t)]);
  for (const h of info.changeHooks ?? []) {
    // A part first on its tab (the area's note: a natural wonder's rules, where they apply and what cannot be made).
    if (h.first) tabs.set(h.tab, [hook(h.id, ...(h.keys ?? [])), ...(tabs.get(h.tab) ?? [])]);
    else add(h.tab, [hook(h.id, ...(h.keys ?? []))]);
  }
  return {
    ...base,
    table: info.table,
    tabs: [...tabs].map(([id, slots]) => ({ id, label: tweakOwnTabLabel(id), slots })),
    goal: {
      exclude: [...info.quickFields.map((q) => q.column), ...prereq, ...sets.flatMap((s) => s.columns), ...(area === 'building' ? ['WonderSplashAnchor'] : []), ...Object.keys(info.boxHooks ?? {}), ...(around?.columns ?? [])],
      // Columns a change never offers as a box (its texts, hidden columns), unless an older file set one, so it can be cleared.
      excludeUnlessSet: [info.textColumn, info.helpColumn, ...info.hidden.map((h) => h.column)].filter((c): c is string => !!c),
      extra: true,
      intoMore: ['text'],
      basicsFirst: true,
      groupsFirst: info.groupsFirst,
      ...(changeInGroups(area, info.table, info.listHooks) ? { inGroups: changeInGroups(area, info.table, info.listHooks) } : {}),
    },
  };
}

/**
 * A natural wonder's tabs of rules the map reads only for a wonder placed by the usual rules: its land and coast rules, its own tile, the tiles around it (a fold per kind of neighbour, its "Looks at" switch first, then a row per
 * tile kind, dimmed while the switch is off) and reshaping; each dimmed, with why, for the two wonders placed by special
 * rules of their own (the Great Barrier Reef, the Rock of Gibraltar). The tabs and the columns they hold.
 */
function naturalWonderAround(): { tabs: Map<string, Slot[]>; columns: string[] } {
  const T = 'Natural_Wonder_Placement';
  const slots: Slot[] = [];
  const columns: string[] = [];
  // The note first in the frame: it describes every box of it (AreaEditor's DimFrame).
  const ownMethod = (inner: Slot[]): Slot[] => [{ t: 'frame', dim: 'naturalWonder.ownMethod', slots: [hook('naturalWonder.ownMethodNote'), ...inner] }];
  const groupsOf = (ids: string[]): Slot[] => ids.map((id) => ({ t: 'group', id }) as Slot);
  const tile = ['centrePlot', 'centreTerrain', 'centreFeature'];
  columns.push(...['often', 'land', ...tile, 'reshape'].flatMap((id) => groupColumns(T, id)));
  for (const g of NATURAL_WONDER_AROUND_GROUPS) {
    const rows = g.kinds.map((k) => row(...aroundRowColumns(k).map((c) => box(c))));
    const extra = g.id === 'aroundPlot' ? [box('AdjacentTilesAvoidAnyland')] : [];
    const held = [g.care, ...extra.map((b) => (b as { column: string }).column), ...g.kinds.flatMap(aroundRowColumns)];
    columns.push(...held);
    slots.push(
      // What the game's own row of the wonder has on in this group, shown with the fold closed.
      hook(`naturalWonder.limits.${g.id}`),
      { t: 'fold', id: g.id, title: groupLabel(T, g.id), keys: held, slots: [box(g.care), { t: 'frame', dim: `naturalWonder.off.${g.id}`, slots: [hook(`naturalWonder.offNote.${g.id}`), ...extra, ...rows] }] }
    );
  }
  return {
    tabs: new Map([
      // Its land, sea and coast rules are not read for those two either (AssignStartingPlots.lua 5262-5269).
      [NATURAL_WONDER_TABS.basics, [...groupsOf(['often']), ...ownMethod(groupsOf(['land']))]],
      [NATURAL_WONDER_TABS.centre, ownMethod(groupsOf(tile))],
      [NATURAL_WONDER_TABS.around, ownMethod(slots)],
      [NATURAL_WONDER_TABS.reshape, ownMethod(groupsOf(['reshape']))],
    ]),
    columns,
  };
}

// ---------------------------------------------------------------- the hand-typed kinds

/** The hand-typed kinds' layouts (their hooks are in src/renderer/src/editors/hooks/). */
function newLayouts(): Partial<Record<NewKind, AreaLayout>> {
  const of = (area: NewKind, table: string, title: string, intro: AreaLayout['intro'], tabs: PlacedTab[], goal: GoalTabs = { ownBoxes: true }, more: Partial<AreaLayout> = {}): AreaLayout => ({
    area,
    mode: 'new',
    kind: area,
    table,
    title,
    intro,
    tabs,
    goal,
    ...more,
  });
  return {
    unit: of('unit', 'Units', 'Unit', { hook: 'unit.intro' }, [
      {
        id: 'basics',
        label: TAB_NAMES.basics,
        slots: [
          row(name('unit'), basedOn('unit')),
          plural('unit'),
          { t: 'keeps' },
          hook('unit.availability', 'ext.availability'),
          heading('Strength and cost'),
          // Its own boxes: columns of its Units row, in the columns' words.
          row(box('Combat'), box('RangedCombat'), box('Moves'), box('Cost')),
          row(box('PrereqTech', 'unit.tech'), box('ObsoleteTech', 'unit.tech')),
          heading('Needs and upgrades'),
          lists('basics', { hooks: { Unit_ClassUpgrades: 'unit.upgradesTo' } }),
        ],
      },
      listTab('abilities', 'Abilities'),
      listTab('buying', 'Building and buying'),
      listTab('type', 'Type and role'),
      // Its own selection sounds beside its art: how it looks and sounds.
      { id: 'text', label: TAB_NAMES.textSound, slots: [text('unit', 'Help'), text('unit', 'Strategy'), text('unit', 'Civilopedia'), text('unit', 'Requirements'), heading('Art'), icon('unit', { named: true }), { t: 'image', place: 'flag', label: L('unit', assetKey('flag')).label, hint: L('unit', assetKey('flag')).hint, named: true }, heading('Sound'), hook('recordings')] },
    ]),
    era: of(
      'era',
      'Eras',
      'Era',
      { hook: 'era.intro' },
      [
        {
          id: ERA_TABS.basics,
          label: TAB_NAMES.basics,
          slots: [row(name('era'), basedOn('era', WORDS.basedOn)), hook('era.techs', 'eraTechs'), text('era', 'ShortDescription', { line: true }), hook('era.shortName')],
        },
        // Its research cost: a column of its Eras row, in the column's words.
        { id: ERA_TABS.start, label: 'Starting a game here', slots: [box('ResearchPercent')] },
      ],
      // Its music and sounds, after the boxes of "Music and look": kept from the era it is based on, shown, not changed.
      { ownBoxes: true, inGroups: { look: [lists(ERA_TABS.more, { part: groupLabel('Eras', 'look') })] } }
    ),
    resource: of(
      'resource',
      'Resources',
      'Resource',
      {
        text: 'A map resource. Pick one to base it on: yours looks like it and is connected the same way.\nThen say what kind it is, what it gives and how players get it: “Scatter it over the map”, under Where it appears, puts it on every new map. An empty box keeps the value of the resource it is based on, as “Keep (4)”.',
      },
      [
        {
          id: 'basics',
          label: TAB_NAMES.basics,
          slots: [
            row(name('resource'), basedOn('resource')),
            plural('resource'),
            { t: 'keeps' },
            // Its kind: a column of its Resources row, as one choice of cards; its happiness for a luxury.
            hook('resource.kind', 'ResourceClassType'),
            hook('resource.happiness', 'Happiness'),
            // How much of it a tile holds: only for a strategic resource, or when it already has rows.
            lists('basics', { hooks: { Resource_QuantityTypes: 'resource.quantity' } }),
            folds(['seeUse', 'basicsRare']),
          ],
        },
        { id: 'gives', label: 'What it gives', slots: [lists('gives', { hooks: { Improvement_ResourceTypes: 'resource.connectedBy' }, keys: ['connectedBy'] }), folds(['giving', 'empire'])] },
        {
          id: 'where',
          label: 'Where it appears',
          slots: [hook('resource.scatter', SCATTER_FIELD), hook('resource.mapNote'), lists('where'), hook('resource.latitude', 'MinLatitude', 'MaxLatitude'), folds(['appears', 'tuning', 'ai'])],
        },
        { id: 'text', label: TAB_NAMES.text, slots: [text('resource', 'Help'), text('resource', 'Civilopedia'), heading('Icon'), icon('resource'), folds(['look'])] },
      ],
      // Every group is placed by a slot here, so the goal tabs add none of them.
      { ownBoxes: true, exclude: allGrouped('Resources') }
    ),
    technology: of(
      'technology',
      'Technologies',
      'Technology',
      { text: 'A new technology: pick its era first, then what it requires and where it sits in the tree.\nA box left on “Default” keeps the game’s value.' },
      [
        {
          id: TECH_TABS.basics,
          label: TAB_NAMES.basics,
          // Its era, cost and square: columns of its fresh row, with the tree's limits (the technology grid stays bespoke).
          slots: [row(name('technology'), hook('technology.era', 'Era')), lists(TECH_TABS.basics), hook('technology.leadsTo', 'ext.leadsTo'), hook('technology.cost', 'Cost'), hook('technology.square', 'GridX', 'GridY')],
        },
        { id: TECH_TABS.unlocks, label: 'What it unlocks', slots: [hook('technology.unlockedBy', 'unlockedBy', 'makeNeed'), hook('technology.crossWater', ...WATER_COLUMNS), lists(TECH_TABS.unlocks)] },
        {
          id: TECH_TABS.text,
          label: TAB_NAMES.text,
          slots: [
            text('technology', 'Help'),
            text('technology', 'Quote'),
            hook('technology.speech', 'AudioIntro', 'AudioIntroHeader'),
            text('technology', 'Civilopedia'),
            icon('technology'),
          ],
        },
        { id: TECH_TABS.more, label: TAB_NAMES.more, slots: [frame(hook('technology.aiNote'), lists(TECH_TABS.more, { hooks: { Technology_Flavors: 'technology.flavours' } }))] },
      ],
      // Columns it sets with controls of its own; their boxes stay for a change to a game technology.
      { ownBoxes: true, exclude: [...WATER_COLUMNS, 'AudioIntro', 'AudioIntroHeader'] },
      // Based on no row: a blank box means the game's default.
      { noBase: true }
    ),
    // A Great Work, written fresh (docs/reference/game-code/religions-great-works-routes.md). "What kind"
    // first; the boxes each kind reads are shown for it, and for any other kind only while they hold a value (so a
    // value its kind ignores can be seen and removed); then how it reaches a game.
    greatWork: of(
      'greatWork',
      'GreatWorks',
      'Great Work',
      { hook: 'greatWork.intro' },
      [
        {
          id: GREAT_WORK_TABS.basics,
          label: TAB_NAMES.basics,
          slots: [
            name('greatWork'),
            hook('greatWork.kind', 'GreatWorkClassType'),
            // A painting must have one; a writing and music may.
            { t: 'when', hook: 'greatWork.picture', slots: [{ t: 'image', place: 'image', label: L('greatWork', assetKey('image')).label, hint: L('greatWork', assetKey('image')).hint, named: true, required: true }] },
            { t: 'when', hook: 'greatWork.ownPicture', slots: [{ t: 'image', place: 'image', label: L('greatWork', assetKey('image')).label, hint: L('greatWork', assetKey('image')).hint, named: true }] },
            { t: 'when', hook: 'greatWork.words', slots: [text('greatWork', 'Quote', { rows: 3 })] },
            { t: 'when', hook: 'greatWork.dig', slots: [row(box('ArtifactClassType', 'greatWork.choose'), box('EraType', 'greatWork.era'))] },
            { t: 'when', hook: 'greatWork.hidden', slots: [box('ArchaeologyOnly')] },
            hook('recordings'),
            hook('greatWork.carriedBy', 'carriedBy'),
          ],
        },
      ],
      { ownBoxes: true },
      // Based on no row: a blank box means the game's default.
      { noBase: true }
    ),
    // A victory-points award, written fresh (the game has none); its boxes are its table's group.
    victoryAward: of('victoryAward', 'SmallAwards', 'Victory points award', { text: VICTORY_AWARD_INTRO }, [{ id: 'basics', label: TAB_NAMES.basics, slots: [name('victoryAward')] }], { ownBoxes: true }, { noBase: true }),
    // A religion, written fresh; what it does comes from its founder's beliefs.
    religion: of(
      'religion',
      'Religions',
      'Religion',
      { hook: 'religion.intro' },
      [{ id: 'basics', label: TAB_NAMES.basics, slots: [name('religion'), text('religion', 'Civilopedia'), icon('religion'), hook('religion.notes')] }],
      { ownBoxes: true },
      { noBase: true }
    ),
    // A leaning of every computer player, written fresh as a strategy of this mod's own
    // (src/core/schema/aiLeanings.ts): who leans, what toward, from and until when, and what your advisor says meanwhile.
    aiLeaning: of(
      'aiLeaning',
      'AIEconomicStrategies',
      'What every computer player leans towards',
      {
        text: 'Make every computer player care more, or less, about something: what they research, which policies they adopt, which wonders they go for and what their cities build.\nIt is always on, from the start of the game or from a technology you choose, until a technology if you choose one. A leader’s own goals still count: this adds to them.',
      },
      [
        { id: 'basics', label: TAB_NAMES.basics, slots: [name('aiLeaning'), hook('aiLeaning.who', 'ext.who'), lists('basics')] },
        { id: STRATEGY_TABS.when, label: 'When it is on', slots: [row(box('TechPrereq', 'aiLeaning.tech'), box('TechObsolete', 'aiLeaning.tech')), box('FirstTurnExecuted')] },
        { id: STRATEGY_TABS.advisor, label: 'Advisor', slots: [row(box('Advisor', 'aiLeaning.advisor'), box('AdvisorCounselImportance')), text('aiLeaning', 'AdvisorCounsel', { rows: 3 })] },
      ],
      // Its boxes are placed above; the strategy table's other columns are 5CAM's to write (aiLeanings.ts).
      { ownBoxes: true, exclude: [...allGrouped('AIEconomicStrategies')] },
      // Based on no row: a blank box means none.
      { noBase: true }
    ),
    // A goal of this mod's own (docs/reference/game-code/other-settings.md, "Flavors"), its name only. A leader's
    // missing value is 0 (CvDatabaseUtility.h 84 SetFlavors default), a city-state's -1, read as DEFAULT_FLAVOR_VALUE
    // (CvMinorCivAI.cpp 9949; CvFlavorManager.cpp 187-191); a human player gets DEFAULT_FLAVOR_VALUE of every flavor
    // (CvFlavorManager.cpp 200-208).
    flavor: of(
      'flavor',
      'Flavors',
      'Goal for computer players',
      {
        text: 'A goal of your own, beside the game’s (Offence, Naval, Wonders…).\nGive your leaders a number for it under their goals, and give your units, buildings and other items a number for it too: a leader with a high number builds and researches those items. A computer player with no number for it has 0, a city-state the middle value, 5. A person playing gets 5 of every goal, yours included, which matters only for what the game decides on their behalf. It changes nothing else in the game, and the game shows its name nowhere.',
      },
      [{ id: 'basics', label: TAB_NAMES.basics, slots: [name('flavor')] }],
      { ownBoxes: true },
      // Based on no row.
      { noBase: true }
    ),
    // core/otherMods.ts: rows of a list another mod makes that belongs to no item; its mod and list, then its
    // lines, are one hook (the lines' boxes are the columns 5CAM read, not a table of the game's).
    otherModList: of(
      'otherModList',
      '',
      'Entries of another mod’s list',
      {
        text: 'Add entries to a list another mod makes that belongs to no item of the game, or remove entries that mod adds.\nRead the mod first under Mod properties, Advanced, “If this mod needs another mod”. 5CAM does not know what the list does: that mod’s own documentation says.',
      },
      [{ id: 'basics', label: TAB_NAMES.basics, slots: [name('otherModList'), hook('otherModList.rows', 'ext.table')] }],
      { off: true },
      { noBase: true }
    ),
    // An encyclopedia page, written fresh (docs/reference/game-code/encyclopedia-and-screens.md).
    concept: of(
      'concept',
      'Concepts',
      'Civilopedia page',
      { hook: 'concept.intro' },
      [
        {
          id: CONCEPT_TABS.basics,
          label: TAB_NAMES.basics,
          // Its title, where it is listed (its section and place: columns of its fresh row), its text, and where the game lists it.
          // Its place offers only pages of its section (the hook's choices).
          slots: [name('concept'), row(box('CivilopediaHeaderType', 'concept.box'), box('InsertBefore', 'concept.box')), text('concept', 'Summary', { rows: 12 }), hook('concept.where')],
        },
        { id: CONCEPT_TABS.related, label: 'Related pages', slots: [box('Advisor', 'concept.box'), lists(CONCEPT_TABS.related)] },
      ],
      // Its columns are boxes in its tabs above, not again as folds.
      { ownBoxes: true, exclude: allGrouped('Concepts') },
      // Based on no row: a blank box means none.
      { noBase: true }
    ),
    improvement: of(
      'improvement',
      'Improvements',
      'Improvement',
      {
        text: 'A tile improvement workers (or Great People) build. Pick one to base it on, then say where it goes, what it gives and how it is built.\nAn empty box keeps the value of the improvement it is based on, as “Keep (20)”.',
      },
      [
        {
          id: 'basics',
          label: TAB_NAMES.basics,
          slots: [
            row(name('improvement'), basedOn('improvement')),
            hook('improvement.prefill', 'prefill'),
            hook('improvement.availability', 'ext.availability'),
            hook('improvement.prereqTech', 'ext.prereqTech'),
            heading('Where it can be built'),
            // Its terrains beside "Also on hills" (its HillsMakesValid column, which also writes the hills terrain row).
            hook('improvement.terrains', ...listFieldsOn('improvement', 'new', 'basics', PARTS.terrains), 'HillsMakesValid'),
            lists('basics', { part: PARTS.features }),
            hook('improvement.resources', 'ext.resourceTypes'),
          ],
        },
        {
          id: 'gives',
          label: 'What it gives',
          slots: [lists('gives', { part: PARTS.yields }), hook('improvement.resourceYields', 'ext.resourceYields'), lists('gives'), box('PillageGold', 'improvement.pillage')],
        },
        {
          id: 'build',
          label: 'How it is built',
          // Its build action: columns of another row (Builds), and its builders (other units' lists).
          slots: [
            hook('improvement.buildStyle', 'ext.buildStyle'),
            hook('improvement.builders', 'ext.builderUnits'),
            hook('improvement.buildTime', 'ext.buildTime'),
            hook('improvement.buildCost', 'ext.buildGoldCost', 'ext.buildGoldPerImprovement'),
            hook('improvement.embarked', 'ext.buildWhileEmbarked'),
            // Its keyboard keys.
            hook('improvement.buildKeys', ...[...KEY_COLUMN_NAMES, 'OrderPriority'].map((c) => `${BUILD_KEYS_FIELD}.${c}`)),
            lists('build'),
          ],
        },
        {
          id: 'rules',
          label: 'More rules',
          slots: [hook('improvement.whoseLand', 'whoseLand', ...WHOSE_LAND_COLUMNS), folds(['placement', 'combat', 'special', 'ruins', 'rare'], { lists: 'rules' })],
        },
        // Its own background sound on the map, beside its icon: how it looks and sounds.
        { id: 'text', label: TAB_NAMES.textSound, slots: [text('improvement', 'Help'), text('improvement', 'Civilopedia'), heading('Icon'), icon('improvement'), folds(['look']), heading('Sound'), hook('recordings')] },
      ],
      { ownBoxes: true, exclude: [...allGrouped('Improvements'), ...WHOSE_LAND_COLUMNS] }
    ),
    building: buildingLayout(),
    civilization: civilizationLayout(),
  };
}

/**
 * A new civilization's layout: three linked edits (its own row, its leader, its unique ability), in the order a
 * beginner fills them in. Its tabs are all its own (no goal tabs). The linked parts are hooks
 * (src/renderer/src/editors/civilization/): its leader's name, "Looks like", its city look, colours and leader
 * scene, its ability, uniques, names, start and AI behaviour.
 */
function civilizationLayout(): AreaLayout {
  const img = (place: string, more: Partial<Extract<Slot, { t: 'image' }>> = {}): Slot => {
    const w = L('civilization', more.of ? `ext.${more.of}.${assetKey(place)}` : assetKey(place));
    return { t: 'image', place, label: w.label, hint: w.hint, named: true, ...more };
  };
  return {
    area: 'civilization',
    mode: 'new',
    kind: 'civilization',
    table: 'Civilizations',
    title: 'Civilization',
    intro: { text: 'A playable civilization: its names, look and leader, unique ability, unique units and buildings, cities, start, and how computer players play it.' },
    goal: { off: true },
    tabs: [
      {
        id: 'basics',
        label: TAB_NAMES.basics,
        slots: [
          heading('Names'),
          row(name('civilization'), { t: 'hook', id: 'civilization.leaderName', fields: ['ext.leader.name'], words: [linked('leader', 'name')] }),
          plural('civilization'),
          row(text('civilization', 'Adjective', { line: true, placeholder: 'name' }), text('civilization', 'Description', { line: true, placeholder: 'empire' })),
          hook('civilization.capitalNote'),
          heading('Look'),
          hook('civilization.looksLike', 'ext.borrowArtFromCiv'),
          hook('civilization.cityLook', 'cityLook'),
          hook('civilization.colours', 'ext.primaryColor', 'ext.secondaryColor'),
          row(img('icon', { required: true }), img('icon', { of: 'leader' })),
          {
            t: 'details',
            title: 'More pictures',
            open: 'civilization.morePictures',
            // Its pictures; its leader's own picture wins over a borrowed scene, so it comes just before that choice.
            slots: [img('alphaIcon'), img('dawnOfMan'), img('map'), img('scene', { of: 'leader' }), hook('civilization.leaderScene', 'ext.borrowSceneFromLeader')],
          },
          // Other columns of its row an older project file holds, so a problem about one can be fixed here.
          hook('civilization.otherColumns'),
          heading('Sound'),
          hook('civilization.music', 'SoundtrackTag'),
          hook('civilization.leaderMusic', 'ext.leaderMusic'),
          hook('recordings'),
        ],
      },
      {
        id: 'ability',
        label: 'Unique ability',
        slots: [{ t: 'hook', id: 'civilization.ability', words: [linked('ability', 'name'), linked('ability', { text: 'Description' })] }],
      },
      { id: 'uniques', label: 'Uniques', slots: [hook('civilization.uniques', 'uniques')] },
      {
        id: 'cities',
        label: CITIES_TAB,
        slots: [
          hook('civilization.names', 'Civilization_CityNames', 'Civilization_SpyNames'),
          hook('civilization.capitalNote'),
          text('civilization', 'DawnOfManQuote'),
          text('civilization', 'Civilopedia', { rows: 5 }),
          text('civilization', 'Civilopedia', { of: 'leader', rows: 5 }),
          text('civilization', 'Lived', { of: 'leader', line: true }),
          // What its leader says, by situation: the list placed in this part (listPlacement.ts), titled by its own words.
          lists('cities', { part: PARTS.speech }),
        ],
      },
      { id: 'start', label: 'Starting place', slots: [hook('civilization.start')] },
      { id: 'ai', label: 'Computer player', slots: [hook('civilization.ai')] },
    ],
  };
}

/** A new building's layout (its hooks: src/renderer/src/editors/hooks/building.tsx). */
function buildingLayout(): AreaLayout {
  const T = 'Buildings';
  // Lists the building draws its own way wherever they are placed (keyed yields, per-citizen yields, the domains' amounts, "in every city").
  const own = {
    Building_YieldModifiers: 'building.keyedYields',
    Building_SeaResourceYieldChanges: 'building.keyedYields',
    Building_YieldChangesPerPop: 'building.perCitizen',
    Building_DomainFreeExperiences: 'building.domains',
    Building_DomainProductionModifiers: 'building.domains',
    Building_PrereqBuildingClasses: 'building.everyCity',
  };
  const at = (tab: string, part: string): Slot => lists(tab, { part, hooks: own });
  const listKeys = (tab: string, part: string) => listFieldsOn('building', 'new', tab, part);
  const group = (id: string): Slot => ({ t: 'group', id });
  const fold = (id: string, title: string, slots: Slot[], counts: { groups?: string[]; keys?: string[] } = {}): Slot => ({ t: 'fold', id, title, slots, ...counts });
  const groupFold = (id: string): Slot => fold(id, groupLabel(T, id), [group(id)], { groups: [id] });
  return {
    area: 'building',
    mode: 'new',
    kind: 'building',
    table: T,
    title: 'Building',
    intro: { text: 'A new building starts as the building it is based on and keeps every value you leave empty: each empty box says what it keeps, as “Keep (2)”.' },
    goal: { ownBoxes: true, exclude: allGrouped(T) },
    tabs: [
      {
        id: 'basics',
        label: TAB_NAMES.basics,
        slots: [
          row(name('building'), basedOn('building')),
          plural('building'),
          hook('building.availability', 'ext.availability'),
          heading('Cost and upkeep'),
          // Its own boxes: columns of its Buildings row, in the columns' words (only given free, it has no cost to pay).
          row(box('PrereqTech', 'building.prereqTech'), hook('building.cost', 'Cost'), box('GoldMaintenance', 'building.maintenance')),
          { t: 'keeps', with: 'building.keeps' },
        ],
      },
      {
        id: 'gives',
        label: 'What it gives',
        slots: [
          heading('Yields in this city'),
          at('gives', PARTS.city),
          group('cityYields'),
          fold('perPop', BUILDING_FOLDS.perPop, [at('gives', BUILDING_FOLDS.perPop)], { keys: listKeys('gives', BUILDING_FOLDS.perPop) }),
          fold('tiles', BUILDING_FOLDS.tiles, [at('gives', BUILDING_FOLDS.tiles)], { keys: listKeys('gives', BUILDING_FOLDS.tiles) }),
          groupFold('happiness'),
          heading('Specialists and Great People'),
          row(box('SpecialistType', 'building.specialist'), box('SpecialistCount', 'building.count')),
          group('greatPeople'),
          at('gives', PARTS.specialists),
          fold('greatWorks', 'Great Works and tourism', [row(box('GreatWorkSlotType', 'building.greatWorkSlot'), box('GreatWorkCount', 'building.count')), group('tourism'), hook('building.themingNote')], {
            groups: ['tourism'],
            keys: ['GreatWorkSlotType', 'GreatWorkCount'],
          }),
          fold('enhanced', BUILDING_FOLDS.enhanced, [box('EnhancedYieldTech', 'building.techKeep'), at('gives', BUILDING_FOLDS.enhanced)], { keys: ['EnhancedYieldTech', ...listKeys('gives', BUILDING_FOLDS.enhanced)] }),
        ],
      },
      {
        id: 'military',
        label: 'Military and defence',
        slots: [heading(groupLabel(T, 'defence')), group('defence'), heading(groupLabel(T, 'trained')), at('military', PARTS.trained), group('trained'), groupFold('empireMilitary')],
      },
      {
        id: 'where',
        label: 'Where and when',
        slots: [
          hook('building.placement', 'placementRules', ...BUILDING_PLACEMENTS.map((p) => p.column), ...PLACEMENT_COLUMN_FLAGS.map((f) => f.column)),
          group('site'),
          heading(groupLabel(T, 'needs')),
          at('where', PARTS.needs),
          group('needs'),
          groupFold('when'),
          fold('buying', groupLabel(T, 'buying'), [hook('building.wonderGoldNote'), group('buying')], { groups: ['buying'] }),
          fold('ai', BUILDING_FOLDS.ai, [at('where', BUILDING_FOLDS.ai)], { keys: listKeys('where', BUILDING_FOLDS.ai) }),
        ],
      },
      {
        id: 'empire',
        label: 'Empire and one-time effects',
        slots: [
          heading(groupLabel(T, 'finished')),
          at('empire', PARTS.finished),
          // Buildings.FreeBuilding names a kind of building (a class): this mod's own kinds are offered last.
          box('FreeBuilding', 'building.freeBuilding'),
          group('finished'),
          groupFold('empireBonuses'),
          groupFold('religion'),
          groupFold('trade'),
          groupFold('rare'),
        ],
      },
      {
        id: 'text',
        label: TAB_NAMES.textSound,
        slots: [
          text('building', 'Help'),
          text('building', 'Strategy'),
          text('building', 'Civilopedia'),
          { t: 'when', hook: 'building.wonderText', slots: [heading('Wonder text'), text('building', 'Quote')] },
          text('building', 'ThemingBonusHelp'),
          heading('Art'),
          icon('building'),
          // A world wonder's picture when it is finished, and the corner of it that stays in view (art/pictures.ts).
          { t: 'when', hook: 'building.wonderPicture', slots: [wonderPicture('building'), group('wonderPicture')] },
          hook('recordings'),
          groupFold('art'),
        ],
      },
    ],
  };
}

/** Every grouped column of a table (an editor that places each of its groups itself). */
function allGrouped(table: string): string[] {
  return columnGroupColumns(TABLE_FIELDS[table]?.groups ?? []);
}

/** The words of a group of a table's boxes (a fold that also holds lists). */
function groupLabel(table: string, id: string): string {
  const label = TABLE_FIELDS[table]?.groups.find((g) => g.id === id)?.label;
  if (!label) throw new Error(`editorLayout.ts: ${table} has no group “${id}”`);
  return label;
}

// ---------------------------------------------------------------- reading it

const CACHE = new Map<string, AreaLayout>();
let NEW: Partial<Record<NewKind, AreaLayout>> | undefined;

/** The layout of an area: a new item's (mode 'new') or a change's (mode 'change'). Undefined for an area with no editor. */
export function areaLayout(area: NewKind | TweakTarget, mode: PlaceMode): AreaLayout | undefined {
  const key = `${mode}:${area}`;
  if (CACHE.has(key)) return CACHE.get(key);
  let out: AreaLayout | undefined;
  if (mode === 'change') out = TWEAK_TARGETS.some((t) => t.target === area) ? changeLayout(area as TweakTarget) : undefined;
  else if ((CLONED_KINDS as readonly NewKind[]).includes(area as NewKind)) out = clonedLayout(area as NewKind);
  else out = (NEW ??= newLayouts())[area as NewKind];
  if (out) out = withLanguagesTab(out);
  if (out) CACHE.set(key, out);
  return out;
}

/**
 * Every editor's "Other languages" fold: the item's words in the game's other languages, one
 * list of every text it writes, drawn by the `translations` hook and keyed `translations` (validate/translations.ts).
 * One view per item rather than a fold under each box: an item writes texts no box holds (a leader's lines, a city
 * name, the words a blank box leaves to its name), and a translator works through all of them in one place. It closes
 * the tab that holds the item's words (the last tab with a text box or a linked edit's words; Basics, with its name,
 * when none has), never a tab of its own: an editor has two to six tabs, so that all fit in one row. The game rules and an AI goal
 * write no words, so theirs has none.
 */
export const TRANSLATIONS_SLOT: Slot = { t: 'hook', id: 'translations', fields: ['translations'] };
function withLanguagesTab(layout: AreaLayout): AreaLayout {
  if (!writesWords(layout) || layout.tabs.length === 0) return layout;
  const holdsWords = (t: PlacedTab) => walkSlots(t.slots).some((s) => s.t === 'text' || (s.t === 'hook' && (s.words?.length ?? 0) > 0));
  let at = layout.tabs.length - 1;
  while (at > 0 && !holdsWords(layout.tabs[at]!)) at--;
  return { ...layout, tabs: layout.tabs.map((t, i) => (i === at ? { ...t, slots: [...t.slots, TRANSLATIONS_SLOT] } : t)) };
}

/**
 * Whether an editor's item writes words of its own the game shows (so it has an "Other languages" tab): a name the game
 * reads, a text box, a linked edit's name or text, or a list of words (city names, a leader's lines). The game rules
 * and an AI goal write none.
 */
function writesWords(layout: AreaLayout): boolean {
  if (layout.area === 'defines') return false;
  const slots = allSlots(layout);
  if (slots.some((s) => s.t === 'text' || (s.t === 'hook' && (s.words?.length ?? 0) > 0))) return true;
  if (layout.mode === 'new' && nameColumns(layout.area as NewKind).length > 0) return true;
  if (layout.mode === 'change') {
    const info = tweakTargetInfo(layout.area as TweakTarget);
    // A change edits only its own area's lists.
    return !!(info.textColumn || info.helpColumn) || info.childTables.some((t) => hasWords(childTableSpec(t.table)));
  }
  return childTablesFor(layout.kind).some(hasWords);
}
const hasWords = (spec: ChildTableSpec | undefined): boolean => !!spec?.columns.some((c) => c.kind === 'words');

/** The slots a slot holds (a row's, a fold's, …), none for the rest. */
function innerSlots(s: Slot): readonly Slot[] {
  return s.t === 'row' || s.t === 'frame' || s.t === 'when' || s.t === 'details' || s.t === 'fold' ? s.slots : [];
}

/** Every slot of a list in order, each container (a row, fold, `when`, `details`, frame) before the slots it holds: the one walk every reader uses. */
export function walkSlots(slots: readonly Slot[]): Slot[] {
  return slots.flatMap((s) => [s, ...walkSlots(innerSlots(s))]);
}

/**
 * The keys a tab's slots hold, for its `fields` ("Go to", problem markers, the reach checks), less the keys only a
 * hook's renderer knows (it adds those). `kind`: the component kind (what it keeps).
 */
export function slotFields(layout: AreaLayout, slots: readonly Slot[]): string[] {
  // A layout and its slots are built once (areaLayout caches them), so a tab's keys are worked out once.
  const hit = FIELDS.get(slots);
  if (hit) return hit;
  const out = slotFieldsOf(layout, slots);
  FIELDS.set(slots, out);
  return out;
}

const FIELDS = new WeakMap<readonly Slot[], string[]>();

function slotFieldsOf(layout: AreaLayout, slots: readonly Slot[]): string[] {
  const out: string[] = [];
  const mode = layout.mode;
  for (const s of walkSlots(slots)) {
    switch (s.t) {
      case 'name':
        out.push('name');
        break;
      case 'plural':
        out.push(PLURAL_NAME_FIELD);
        break;
      case 'basedOn':
        out.push(boxKey(s));
        break;
      case 'keeps': {
        // "What it keeps" shows every list of its kind not placed on a tab of its own, and the switch where its base has
        // effects to leave out (InheritedRows).
        const placed = placedTableKeys(layout.area as ComponentKind);
        const hasSwitch = cloneChildTables(layout.kind).some((t) => t.role === 'effect');
        out.push(...(hasSwitch ? ['row.noCopiedEffects'] : []), ...childTablesFor(layout.kind).map((c) => c.table).filter((t) => !placed.includes(t)));
        break;
      }
      case 'box':
        out.push(s.column);
        break;
      case 'folds':
        for (const id of s.groups) out.push(...groupColumns(layout.table, id), ...(s.lists ? listFieldsOn(layout.area, mode, s.lists, groupLabel(layout.table!, id)) : []));
        break;
      case 'lists':
        out.push(...listFieldsOn(layout.area, mode, s.tab, s.part), ...(s.keys ?? []));
        break;
      case 'text':
      case 'image':
        out.push(boxKey(s));
        break;
      case 'hook':
        out.push(...(s.fields ?? []));
        break;
      case 'group':
        out.push(...groupColumns(layout.table, s.id));
        break;
      case 'fold':
        for (const id of s.groups ?? []) out.push(...groupColumns(layout.table, id));
        out.push(...(s.keys ?? []));
        break;
      default:
        break;
    }
  }
  return [...new Set(out)];
}

/** The columns of one group of a table (by id). */
function groupColumns(table: string | undefined, id: string): string[] {
  const g = table ? TABLE_FIELDS[table]?.groups.find((x) => x.id === id) : undefined;
  if (!g) throw new Error(`editorLayout.ts: ${table} has no group “${id}”`);
  return columnGroupColumns([g]);
}

/** Every slot of a layout, the goal tabs' fold slots included, containers and all (walkSlots). */
export function allSlots(layout: AreaLayout): Slot[] {
  return [...layout.tabs.flatMap((t) => walkSlots(t.slots)), ...Object.values(layout.goal.inGroups ?? {}).flatMap((s) => walkSlots(s))];
}

/** A box's words and the key "Go to" finds it by. */
export interface BoxWords {
  key: string;
  label: string;
  hint?: string | undefined;
  /** A text's box of one line. */
  line?: boolean | undefined;
}

/** An area's boxes of words and pictures (`layoutWords`). */
interface AreaWords {
  name?: BoxWords | undefined;
  /** Its "This name is plural" tick box, for the kinds that have one. */
  plural?: BoxWords | undefined;
  /** Its own texts, by the column the game reads each from, in the order the editor shows them. */
  texts: Map<string, BoxWords>;
  /** Its own images, by place. */
  images: Map<string, BoxWords>;
  /** A linked edit's names and texts (a civilization's leader's name, its ability's name and description), in order. */
  linked: readonly LinkedWords[];
  /** A linked edit's images (a civilization's leader portrait), by place. */
  linkedImages: readonly (BoxWords & { of: 'leader'; place: string })[];
}

/** The label of an item's name box: a wonder's asks for its own name, not a building's, though both are one kind here. */
export function nameLabelOf(c: ModComponent, label: string): string {
  return isNew(c, 'building') && ['wonder', 'national'].includes(c.ext.availability.mode) ? 'Wonder name' : label;
}

const WORDS_CACHE = new Map<string, AreaWords>();

/**
 * The words of an area's name, text and image boxes as its layout places them (the one source the settings index and
 * "What this mod does" name them by): its name box, each text box by the column the game reads it from, each image
 * picker by its place, and the names and texts its hooks edit for a linked edit (`words` on a hook slot).
 */
export function layoutWords(area: NewKind | TweakTarget, mode: PlaceMode): AreaWords {
  const k = `${mode}:${area}`;
  const hit = WORDS_CACHE.get(k);
  if (hit) return hit;
  const layout = areaLayout(area, mode);
  const out = { name: undefined as BoxWords | undefined, plural: undefined as BoxWords | undefined, texts: new Map<string, BoxWords>(), images: new Map<string, BoxWords>(), linked: [] as LinkedWords[], linkedImages: [] as AreaWords['linkedImages'][number][] };
  for (const s of layout ? allSlots(layout) : []) {
    if (s.t === 'name') out.name ??= { key: 'name', label: s.label, hint: s.hint };
    if (s.t === 'plural') out.plural ??= { key: PLURAL_NAME_FIELD, label: s.label, hint: s.hint };
    if (s.t === 'text' && s.of) out.linked.push({ of: s.of, part: { text: s.column }, key: boxKey(s), label: s.label, hint: s.hint, line: s.line });
    if (s.t === 'text' && !s.of && !out.texts.has(s.column)) out.texts.set(s.column, { key: boxKey(s), label: s.label, hint: s.hint, line: s.line });
    if (s.t === 'image' && !s.of && !out.images.has(s.place)) out.images.set(s.place, { key: boxKey(s), label: s.label, hint: s.hint });
    if (s.t === 'image' && s.of) out.linkedImages.push({ of: s.of, place: s.place, key: boxKey(s), label: s.label, hint: s.hint });
    if (s.t === 'hook') out.linked.push(...(s.words ?? []));
  }
  WORDS_CACHE.set(k, out);
  return out;
}

/**
 * How "What this mod does" says a change's new words, by the column they replace: its own explanation, not the box's
 * label ("renamed to “…”", "new description: “…”", "new Civilopedia text: “…”"). The settings index names each
 * change text by these words too (`Setting.said`), so the reach test finds it where the preview says it.
 */
export function changeTextWords(area: TweakTarget, column: string): string {
  const info = tweakTargetInfo(area);
  if (column === info.textColumn) return info.textWords?.name?.said ?? 'renamed to';
  if (column === info.helpColumn) return info.textWords?.help?.said ?? 'new description';
  const own: Record<string, string> = {
    Strategy: 'new strategy text',
    Civilopedia: 'new Civilopedia text',
    DawnOfManQuote: 'new Dawn of Man speech',
    Adjective: 'new adjective',
    Description: 'new full name',
    DisabledHelp: 'new help when it cannot be used',
  };
  // A city-state's Civilopedia page is its history (its box says so).
  if (area === 'cityState' && column === 'Civilopedia') return 'new history';
  // Its box's words inside a sentence: "New Civilopedia history" -> "new Civilopedia history"; the game's names keep their capitals.
  const label = (layoutWords(area, 'change').texts.get(column)?.label ?? column).replace(/^New /, '');
  return own[column] ?? `new ${/^(?:Civilopedia|Hall of Fame)\b/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1)}`;
}

/** The columns a new item's name is written to: its area's name column (a belief's ShortDescription), and a city-state's short name too. */
export function nameColumns(kind: NewKind): string[] {
  if (kind === 'civilization') return ['ShortDescription'];
  // Rows of another mod's list: no row of its own, so its name is written nowhere.
  if (OTHER_MOD_TABLE_KINDS.has(kind)) return [];
  const info = TWEAK_TARGETS.some((t) => t.target === kind) ? tweakTargetInfo(kind as TweakTarget) : undefined;
  const column = info?.textColumn ?? 'Description';
  // A row with no name column (a leaning of every computer player, a strategy row: its name is the app's only).
  const table = areaSpec(kind, 'new').table;
  if (table && DB_TABLE_COLUMNS[table] && !DB_TABLE_COLUMNS[table]!.includes(column)) return [];
  return kind === 'cityState' ? [column, 'ShortDescription'] : [column];
}
