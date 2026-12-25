/**
 * The settings index: every setting the app can write, one entry each, derived
 * from the app's own registries (never a hand list). It is the universe
 * tests/surface-reach.test.ts measures on every surface (validation, "Go to",
 * "What this mod does", the method
 * catalogue, the words).
 *
 * - Boxes of a new item: its table's `TABLE_FIELDS` featured and grouped
 *   columns, per kind (the unique ability's `Traits` for a civilization).
 * - Boxes of a change to the game's own: every column a `TWEAK_TARGETS` area
 *   offers (its stat boxes, its own groups, its table's groups, its text and
 *   column-set controls), as tests/change-area-reach.test.ts places them, less
 *   the hidden ones.
 * - Lists: every child-table spec a kind may write, and every list an area
 *   offers (`childTables`; a change's add-on boxes became lists in format 7).
 *
 * - A new civilization's leader and civilization: the columns and lists its
 *   change areas (`civilization`, `leader`) offer: its leader's personality
 *   (`ext.leader.columns`), its names, colours, city look, ….
 * - Texts and pictures: a new item's texts (`texts`) and icon (`assets`), a
 *   change's new name, description and other words.
 *
 * A setting a bespoke part of the app writes rather than a box of its record
 * (a new item's name, its class and who can build it, a civilization's colours
 * and start bias) is marked
 * `typed`, with its control's key where the model knows it. Browser-safe; no
 * React. Built once and kept.
 *
 * - Global rules: one box of a `defines` change per rule the Game rules page browses, in its words
 *   (ruleTopics.ts ruleTitle, ruleHint), keyed by its game name.
 */

import { MUSIC_CHOICES } from './schema/gameSounds2d';
import { AREA_KIND, TWEAK_TARGETS, tweakExtraGroups, tweakTargetInfo, type TweakQuickField, type TweakTargetInfo } from './schema/tweaks';
import { TABLE_FIELDS, columnGroupColumns, columnWords, ownBoxColumns, type AnyColumnSpec, type ColumnGroup } from './schema/tableFields';
import { allChildTableSpecs, childTableLabelByHand, childTableSpec } from './schema/childTables';
import { listWordsOf } from './schema/listWords';
import { MANAGED_COLUMNS } from './schema/managedColumns';
import { CHANGE_TEXT_WORDS, changeHelpWords, fieldLabel, type FieldLabel } from './schema/fieldLabels';
import { PERSONALITY_FIELDS } from './schema/civ5data';
import { humanizeColumn } from './format';
import type { ComponentKind, NewKind, TweakTarget } from './types';
import { audioPlaces } from './art/audio';
import { assetKey, textKey } from './types';
import { changeTextWords, layoutWords, type BoxWords } from './schema/editorLayout';
import { areaAssets, areaSpec, LEADER_ASSETS } from './schema/areas';
import { kindTable as itemKindTable } from './itemView';
import { COMPONENT_KINDS } from './registry';
import { SCATTER_FIELD, SCATTER_LIMITS } from './resourceScatter';
import { RULE_INPUTS, SCRIPT_KINDS, inputField, inputWords } from './gameplay';
import { BROWSE_RULES, ruleHint, ruleTitle, ruleTitleByName, ruleTitleSource } from './schema/ruleTopics';

/** Where a setting's value is stored, as a path into the component (see {@link Setting.record}). */
type SettingRecord = 'columns' | 'ext.leader.columns' | 'ext.ability.columns' | 'lists' | 'texts' | 'ext.leader.texts' | 'ext.ability.texts' | 'assets' | 'ext.leader.assets' | 'field' | 'ext.gameplayRules';

/** What kind of value a box takes, from its spec: what a probe sets and what a wrong value is. */
type SettingValueKind = 'number' | 'flag' | 'select' | 'text';

export interface Setting {
  /** Stable id: `<owner>/<Table>.<Column>` for a box, `<owner>/<Table>` for a list. */
  id: string;
  /** The kind of a new item, or `tweak:<area>` for a change to the game's own. */
  owner: string;
  /** The component kind that writes it ('tweak' for a change). */
  kind: ComponentKind;
  /** The change area, for a change. */
  area?: TweakTarget | undefined;
  /** The game table it writes (the list's table for a list). */
  table: string;
  /** The column, for a box. */
  column?: string | undefined;
  /** The list's table, for a list. */
  list?: string | undefined;
  /**
   * The control: a box of a group, a change's stat box (`quick`), a new item's featured column with a control of
   * its own (`featured`), a change's text or column-set control (`dedicated`), or a list.
   */
  control: 'box' | 'quick' | 'featured' | 'dedicated' | 'list';
  /** Written by a bespoke part of the app (its name and texts, icon, class, colours) rather than a box of a column or list record. */
  typed: boolean;
  /**
   * Where the value is stored on the component, as a path into it: a column record (`columns`, a new
   * civilization's leader's `ext.leader.columns` and ability's `ext.ability.columns`), `lists` for a list, its words
   * (`texts`), its images (`assets`), or `field` for a field of its own, at the path its box is keyed by
   * (`fieldKeys[0]`: `name`, `ext.leader.name`, `ext.ability.name`). Undefined when the model does not know the field
   * (its key is a hook's own).
   */
  record?: SettingRecord | undefined;
  /**
   * The key of its value in its record when that is not its column: an image's place (`icon`, which the icon picker
   * writes to its IconAtlas and PortraitIndex columns and, for a unit, its flag's). A text is keyed by its column, but for a leader's dates (`Lived`).
   */
  key?: string | undefined;
  /**
   * The keys the editor gives its control (what "Go to" looks for), most specific first: what it edits in the item
   * edit (its column, `texts.<column>`, `assets.<place>`, a list's table, `ext.leader.name`) or a hook's own key
   * (`whoseLand`, `cityLook`, `uniques`). Empty when unknown.
   */
  fieldKeys: string[];
  /** For a box: the kind of value it takes, when its spec says. */
  valueKind?: SettingValueKind | undefined;
  /** For a box: its spec (limits, choices), when it has one. */
  spec?: AnyColumnSpec | TweakQuickField | undefined;
  /** The words it is shown under. */
  label: string;
  /**
   * The words "What this mod does" says it by, when they are not its label: a change's new texts ("renamed to",
   * "new description", editorLayout.ts `changeTextWords`), said in the preview's own explanation.
   */
  said?: string | undefined;
  /**
   * `hand`: written for it; `machine`: made from the column or table name; `editor`: the typed control's words, kept in
   * the editor; `generated`: a global rule's title made by a family template or from its game name (ruleTopics.ts).
   */
  labelSource: 'hand' | 'machine' | 'editor' | 'generated';
  /** Its hint, if any. */
  hint?: string | undefined;
}

/** A new item's table: the kind's own area's (a civilization's unique ability, `trait`; its own row and its leader's are civilizationColumns). */
function kindTable(kind: ComponentKind): string | undefined {
  const target = (kind === 'civilization' ? 'trait' : kind) as TweakTarget;
  // A kind with no change area (a Great Work): the table its new items are rows of.
  return TWEAK_TARGETS.some((t) => t.target === target) ? tweakTargetInfo(target).table : itemKindTable(kind);
}

/** The spec of a column in some groups, with the kind of value it takes. */
function specIn(groups: ColumnGroup[], column: string): { spec: AnyColumnSpec; valueKind: SettingValueKind } | undefined {
  for (const g of groups) {
    for (const s of g.numbers ?? []) if (s.column === column) return { spec: s, valueKind: 'number' };
    for (const s of g.flags ?? []) if (s.column === column) return { spec: s, valueKind: 'flag' };
    for (const s of g.selects ?? []) if (s.column === column) return { spec: s, valueKind: 'select' };
    for (const s of g.texts ?? []) if (s.column === column) return { spec: s, valueKind: 'text' };
  }
  return undefined;
}

/** The boxes of a new item of `kind`. */
function newItemBoxes(kind: ComponentKind): Setting[] {
  const table = kindTable(kind);
  const fields = table ? TABLE_FIELDS[table] : undefined;
  if (!table || !fields) return [];
  const grouped = columnGroupColumns(fields.groups);
  const featured = fields.featured.filter((c) => c !== 'ID' && c !== 'Type' && !grouped.includes(c));
  const out: Setting[] = [];
  for (const column of grouped) {
    // A civilization's ability's free building and free unit have boxes of their own on its tab, over the same column.
    const own = kind === 'civilization' ? TRAIT_OWN_BOX_COLUMNS[column] : undefined;
    const found = specIn(fields.groups, column)!;
    out.push({
      id: `${kind}/${table}.${column}`,
      owner: kind,
      kind,
      table,
      column,
      control: own ? 'featured' : 'box',
      typed: false,
      record: kind === 'civilization' ? 'ext.ability.columns' : 'columns',
      fieldKeys: [column],
      valueKind: found.valueKind,
      spec: found.spec,
      label: found.spec.label,
      labelSource: 'hand',
      hint: found.spec.hint,
    });
  }
  for (const column of featured) {
    // A featured column with words in the one word source is shown under them; else the editor's own.
    const found = fields.words ? columnWords(table, column) : undefined;
    const words = found?.spec;
    // A box of the column (format 9), unless a bespoke part of the app writes it: its identity, texts, icon or class
    // (MANAGED_COLUMNS), or another of its settings (who can build it, its terrains: BESPOKE_COLUMNS).
    const bespoke = !ownBoxColumns(table).includes(column);
    const control = CONTROL_KEYS[`${table}.${column}`];
    // A text, its image or its name: a box of the editor's layout, in its words.
    // Its icon is one setting, at its IconAtlas column: the one picker also writes PortraitIndex and a unit's flag columns.
    if (bespoke && ICON_ALSO.has(column) && partOf(kind, table, 'IconAtlas')) continue;
    const part = bespoke ? partOf(kind, table, column) : undefined;
    out.push({
      id: `${kind}/${table}.${column}`,
      owner: kind,
      kind,
      table,
      column,
      control: 'featured',
      typed: !!bespoke && !part,
      ...(part
        ? { ...part.where, fieldKeys: [part.box.key] }
        : bespoke
          ? { fieldKeys: [] }
          : { record: 'columns' as const, fieldKeys: [column, ...(control ? [control] : [])], valueKind: found?.box, spec: found?.spec }),
      label: part?.box.label ?? words?.label ?? humanizeColumn(column),
      labelSource: part ? 'hand' : words ? 'hand' : 'editor',
      hint: part ? part.box.hint : words?.hint,
    });
  }
  // Its other pictures (a building's wonder picture): each a box of its layout, at the column it is written to.
  // A picture already indexed as a featured column of its row (a painting's, GreatWorks.Image: partOf) is not added twice.
  if (kind !== 'civilization') {
    const have = new Set(out.map((s) => s.id));
    out.push(...pictureSettings(kind, kind, table, areaAssets(kind as NewKind, 'new'), layoutWords(kind as NewKind, 'new'), undefined).filter((s) => !have.has(s.id)));
  }
  return out;
}

/** The pictures of an item other than its icon (a building's wonder picture), as settings of its `assets`, keyed by place. */
function pictureSettings(owner: string, kind: ComponentKind, table: string, assets: readonly { place: string; column: string }[], words: ReturnType<typeof layoutWords>, area: TweakTarget | undefined): Setting[] {
  // A new item's icon is indexed with its row's columns (partOf); a change's icons here, each by its atlas column.
  return assets
    .filter((a) => area !== undefined || a.place !== 'icon')
    .flatMap((a) => {
      const box = words.images.get(a.place);
      if (!box) return [];
      // A change's icon by its picker (a command's IconAtlas is also its "Button picture"'s setting).
      return [{ id: area !== undefined && ['icon', 'flag', 'alphaIcon', 'adoptedIcon'].includes(a.place) ? `${owner}/${table}.${a.column}#icon` : `${owner}/${table}.${a.column}`, owner, kind, ...(area ? { area } : {}), table, column: a.column, control: 'featured' as const, typed: false, record: 'assets' as const, key: a.place, fieldKeys: [box.key], label: box.label, labelSource: 'hand' as const, hint: box.hint }];
    });
}

/** The columns a new item's icon writes: its icon and portrait (every kind), and a unit's flag, made from the icon. */
const ICON_ALSO = new Set(['PortraitIndex', 'UnitFlagAtlas', 'UnitFlagIconOffset']);

/**
 * A bespoke column of a new item's row that is one of its boxes in the editor's layout: a text
 * (`texts`, by its column) or its icon (`assets`, at `icon`). Undefined for the rest: its name (its identity, the title
 * of every line about it), its class and who can build it (the typed settings left).
 */
function partOf(kind: ComponentKind, table: string, column: string): { box: BoxWords; where: Pick<Setting, 'record' | 'key' | 'valueKind'> } | undefined {
  // Only its own row's (a civilization's ability's Traits columns are its linked edit's: civilizationParts).
  if (kind === 'civilization' || table !== areaSpec(kind as NewKind, 'new').table) return undefined;
  const words = layoutWords(kind as NewKind, 'new');
  const text = words.texts.get(column);
  if (text) return { box: text, where: { record: 'texts', valueKind: 'text' } };
  const recording = audioPlaces(kind).find((a) => a.column === column);
  if (recording) return { box: { ...recording, key: assetKey(recording.place) }, where: { record: 'assets', key: recording.place } };
  const icon = words.images.get('icon');
  if (icon && column === 'IconAtlas') return { box: icon, where: { record: 'assets', key: 'icon' } };
  // Another image of its area, by the column it is written to (a painting's picture, GreatWorks.Image).
  const asset = areaAssets(kind as NewKind, 'new').find((a) => a.column === column && a.place !== 'icon');
  const box = asset ? words.images.get(asset.place) : undefined;
  if (asset && box) return { box, where: { record: 'assets', key: asset.place } };
  return undefined;
}

/**
 * A new civilization's words and pictures the change areas do not offer: its Civilopedia
 * history, icon, symbol and Dawn of Man picture, its leader's portrait and its page's texts, and its ability's name and description, each
 * a setting of its record in its box's words (the layout's, `layoutWords`). Its leader's name and its other texts are
 * indexed from the change areas (civilizationColumns).
 */
function civilizationParts(taken: ReadonlySet<string>): Setting[] {
  const words = layoutWords('civilization', 'new');
  const base = { owner: 'civilization', kind: 'civilization' as const, control: 'featured' as const, typed: false, labelSource: 'hand' as const };
  const out: Setting[] = [];
  const add = (table: string, column: string, box: BoxWords, where: Pick<Setting, 'record' | 'key' | 'valueKind'>) => {
    const id = `civilization/${table}.${column}`;
    if (!taken.has(id)) out.push({ ...base, id, table, column, ...where, fieldKeys: [box.key], label: box.label, hint: box.hint });
  };
  for (const [column, box] of words.texts) add('Civilizations', column, box, { record: 'texts', valueKind: 'text' });
  for (const a of areaAssets('civilization', 'new')) {
    const box = words.images.get(a.place);
    if (box) add('Civilizations', a.column, box, { record: 'assets', key: a.place });
  }
  for (const a of audioPlaces('civilization')) {
    if (a.place === 'narration') {
      add('Civilizations', a.column, { ...a, key: assetKey(a.place) }, { record: 'assets', key: a.place });
    } else {
      // Two distinct audio script rows share the same column.
      out.push({ ...base, id: `civilization/Audio_2DSounds.${a.column}#${a.place}`, table: 'Audio_2DSounds', column: a.column,
        record: 'assets', key: a.place, fieldKeys: [assetKey(a.place)], label: a.label, hint: a.hint });
    }
  }
  // Its leader's images: its portrait (IconAtlas) and its own still scene (ArtDefineTag names the scene file).
  for (const i of words.linkedImages) add('Leaders', LEADER_ASSETS.find((a) => a.place === i.place)?.column ?? 'IconAtlas', i, { record: 'ext.leader.assets', key: i.place });
  for (const l of words.linked) {
    if (l.of === 'leader') {
      // Its page's texts hang off its tag, so the dates line has no column of its own: keyed by its text.
      if (l.part !== 'name') add('Leaders', l.part.text === 'Lived' ? 'CivilopediaTag' : l.part.text, l, { record: 'ext.leader.texts', key: l.part.text, valueKind: 'text' });
      continue;
    }
    if (l.part === 'name') add('Traits', 'ShortDescription', l, { record: 'field', valueKind: 'text' });
    else add('Traits', l.part.text, l, { record: 'ext.ability.texts', valueKind: 'text' });
  }
  return out;
}

/** A new civilization's ability's columns with a box of their own on its tab (its free building and free unit), over the same column. */
const TRAIT_OWN_BOX_COLUMNS: Readonly<Record<string, true>> = { FreeBuilding: true, FreeUnit: true, FreeUnitPrereqTech: true };

/** A featured column whose box is one control over several columns, by that control's key ("Go to" finds either). */
const CONTROL_KEYS: Readonly<Record<string, string>> = {
  'Improvements.OutsideBorders': 'whoseLand',
  'Improvements.InAdjacentFriendly': 'whoseLand',
  'Improvements.OnlyCityStateTerritory': 'whoseLand',
  'Improvements.IgnoreOwnership': 'whoseLand',
  // A new city-state's city look: one pick over its three ArtStyle columns.
  'MinorCivilizations.ArtStyleType': 'cityLook',
  'MinorCivilizations.ArtStyleSuffix': 'cityLook',
  'MinorCivilizations.ArtStylePrefix': 'cityLook',
};

/** The boxes of a change to the game's own in area `a`. */
function changeBoxes(a: TweakTargetInfo): Setting[] {
  const owner = `tweak:${a.target}`;
  const fields = TABLE_FIELDS[a.table];
  const managed = MANAGED_COLUMNS[a.table] ?? new Set<string>();
  const extra = tweakExtraGroups(a.target);
  const tableGroupCols = fields ? columnGroupColumns(fields.groups).filter((c) => !managed.has(c) && a.columns.includes(c)) : [];
  const hidden = new Set(a.hidden.map((h) => h.column));
  // The text and column-set controls, by the key of their box (and a change's new name's and description's words).
  const dedicated = new Map<string, { key: string; words?: FieldLabel }>();
  if (a.textColumn) dedicated.set(a.textColumn, { key: textKey(a.textColumn), words: a.textWords?.name ?? CHANGE_TEXT_WORDS.name });
  if (a.helpColumn) dedicated.set(a.helpColumn, { key: textKey(a.helpColumn), words: changeHelpWords(a) });
  for (const t of a.textColumns ?? []) dedicated.set(t.column, { key: textKey(t.column) });
  for (const s of a.columnSets ?? []) for (const c of s.columns) dedicated.set(c, { key: s.field });
  const offered = [...new Set([...a.quickFields.map((q) => q.column), ...columnGroupColumns(extra), ...tableGroupCols, ...dedicated.keys()])].filter((c) => !hidden.has(c));
  const out: Setting[] = [];
  for (const column of offered) {
    const quick = a.quickFields.find((q) => q.column === column);
    const found = quick ? { spec: quick, valueKind: 'number' as const } : (specIn(extra, column) ?? (fields ? specIn(fields.groups, column) : undefined));
    const base = { id: `${owner}/${a.table}.${column}`, owner, kind: 'tweak' as const, area: a.target, table: a.table, column };
    const own = dedicated.get(column);
    const key = own?.key;
    if (key && !found) {
      const words = own.words ?? fieldLabel('tweak', key) ?? fieldLabel(AREA_KIND[a.target] ?? 'tweak', key);
      // A column of a pick over several columns (the city look's three ArtStyle columns, as a new civilization's is
      // since format 10; "Whose land" over four Yes/No columns): a box of its column, set by the pick.
      const set = (a.columnSets ?? []).find((x) => x.columns.includes(column));
      // A Yes/No column of the pick takes 1 or 0 (its choices are numbers); the city look's take its names.
      const flag = !!set && set.options.every((o) => [0, 1].includes(o.values[column] as number));
      // A text of the change (a new name, description or other words): a text box of its layout, in its words.
      const text = layoutWords(a.target, 'change').texts.get(column);
      const where = flag
        ? { typed: false, record: 'columns' as const, valueKind: 'flag' as const }
        : set
          ? {
              typed: false,
              record: 'columns' as const,
              valueKind: 'select' as const,
              spec: { column, label: words?.label ?? column, options: [...new Set(set.options.map((o) => String((o.values as Record<string, unknown>)[column] ?? '')))].map((v) => ({ value: v, label: v })) },
            }
          : text
            ? { typed: false, record: 'texts' as const, valueKind: 'text' as const }
            : { typed: true, record: undefined };
      out.push({
        ...base,
        control: 'dedicated',
        ...where,
        fieldKeys: [key],
        label: text?.label ?? words?.label ?? humanizeColumn(column),
        ...(text ? { said: changeTextWords(a.target, column) } : {}),
        labelSource: text || words ? 'hand' : 'editor',
        // The box's own hint, without the editor's "Blank keeps the game's" (its blank's words are its placeholder).
        hint: words?.hint ?? text?.hint,
      });
      continue;
    }
    out.push({
      ...base,
      control: quick ? 'quick' : 'box',
      typed: false,
      record: 'columns',
      fieldKeys: [column],
      valueKind: found?.valueKind,
      spec: found?.spec,
      label: found?.spec.label ?? humanizeColumn(column),
      labelSource: found ? 'hand' : 'machine',
      hint: found?.spec.hint,
    });
  }
  return out;
}

/**
 * The keys of a new civilization's own fields (its names, colours: bespoke) for the columns and lists of its
 * civilization and leader that its change areas offer under other keys (a change's "Rename to" is the
 * civilization's `name`). Text columns and the city look take their key from the area itself (`textColumns`,
 * `columnSets`). "Go to" (tests/surface-reach-goto.test.tsx) checks every key against the editor. A column or list
 * missing here is still indexed, as a field whose key is unknown.
 */
const CIVILIZATION_KEYS: Readonly<Record<string, string>> = {
  // (Its leader's personality is a box of each Leaders column since format 9: `Leaders.<column>`.)
  'Civilizations.ShortDescription': 'name',
  'Civilizations.DefaultPlayerColor': 'ext.primaryColor',
  'Leaders.Description': 'ext.leader.name',
  'Civilizations.SoundtrackTag': 'SoundtrackTag',
  Civilization_UnitClassOverrides: 'uniques',
  Civilization_BuildingClassOverrides: 'uniques',
  // (Its names, start bias, religion and leader's goals and attitudes are lists of a new civilization since format 8.)
};

/**
 * A new civilization's settings beyond its unique ability: the columns and lists of its civilization and leader,
 * as the change areas of the same kind (`civilization`, `leader`) offer them. Its leader's personality is a box of
 * each Leaders column (`ext.leader.columns`, keyed `Leaders.<column>`); its texts and city look are records of their
 * own (`texts`, `columns`); its name and its leader's are fields (`name`, `ext.leader.name`); its colours and uniques
 * are hooks.
 */
function civilizationColumns(listed: ReadonlySet<string>): Setting[] {
  const out: Setting[] = [];
  const areas = TWEAK_TARGETS.filter((a) => AREA_KIND[a.target] === 'civilization' && a.table !== kindTable('civilization'));
  for (const a of areas) {
    const textKeys = new Map((a.textColumns ?? []).map((t) => [t.column, textKey(t.column)]));
    const sets = new Map((a.columnSets ?? []).flatMap((set) => set.columns.map((c) => [c, set] as const)));
    for (const change of changeBoxes(a)) {
      const column = change.column!;
      // Existing pictures are a change-only picker. A new civilization takes its own artwork.
      if (sets.get(column)?.field === 'gamePicture') continue;
      // Whether a game civilization can be chosen: a new civilization always can, so it has no such box.
      if (sets.get(column)?.field === 'playable') continue;
      // A game civilization's new page: a new civilization writes its page from its history box.
      if (a.textColumns?.some((t) => t.column === column && t.page)) continue;
      const personality = PERSONALITY_FIELDS.find((p) => p.column === column);
      if (personality) {
        // Its leader's personality: a box of the Leaders column (`leaderChanges`, format 9), in the column's words.
        out.push({
          id: `civilization/${a.table}.${column}`,
          owner: 'civilization',
          kind: 'civilization',
          table: a.table,
          column,
          control: 'featured',
          typed: false,
          record: 'ext.leader.columns',
          fieldKeys: [`Leaders.${column}`],
          valueKind: 'number',
          spec: change.spec,
          label: change.label,
          labelSource: 'hand',
          hint: change.hint,
        });
        continue;
      }
      const set = sets.get(column);
      const key = textKeys.get(column) ?? set?.field ?? CIVILIZATION_KEYS[`${a.table}.${column}`];
      const words = key ? fieldLabel('civilization', key) : undefined;
      // Where it is stored: a text of its row (`texts`), a column of its city look's (one pick over the
      // three ArtStyle columns, `columns`), its name or its leader's (fields of their own); colours are a hook.
      const where: Pick<Setting, 'record' | 'valueKind' | 'spec' | 'typed'> | undefined = textKeys.has(column)
        ? { record: a.table === 'Leaders' ? 'ext.leader.texts' : 'texts', valueKind: 'text', typed: false }
        : set
          ? {
              record: 'columns',
              valueKind: 'select',
              typed: false,
              spec: { column, label: words?.label ?? column, options: [...new Set(set.options.map((o) => String(o.values[column as keyof typeof o.values] ?? '')))].map((v) => ({ value: v, label: v })) },
            }
          : key === 'name'
            ? { record: 'field', valueKind: 'text', typed: false }
            : key === 'ext.leader.name'
              ? { record: 'field', valueKind: 'text', typed: false }
              : key === 'SoundtrackTag'
                ? { record: 'columns', valueKind: 'select', typed: false, spec: { column, label: words?.label ?? column, options: [...MUSIC_CHOICES] } }
                : undefined;
      out.push({
        id: `civilization/${a.table}.${column}`,
        owner: 'civilization',
        kind: 'civilization',
        table: a.table,
        column,
        control: 'featured',
        typed: true,
        record: undefined,
        ...where,
        fieldKeys: key ? [key] : [],
        label: words?.label ?? humanizeColumn(column),
        labelSource: words ? 'hand' : 'editor',
        hint: words?.hint,
      });
    }
  }
  for (const a of TWEAK_TARGETS.filter((x) => AREA_KIND[x.target] === 'civilization')) {
    for (const { table } of a.childTables) {
      if (listed.has(table)) continue;
      const key = CIVILIZATION_KEYS[table];
      const list = listSetting('civilization', 'civilization', table, undefined, undefined, false);
      out.push({ ...list, typed: true, fieldKeys: key ? [key] : [] });
    }
  }
  return out;
}

/** A list setting. `typedKey`: the key of the control that edits it in its own shape (`editField`), when not its table. */
function listSetting(owner: string, kind: ComponentKind, table: string, area: TweakTarget | undefined, typedKey: string | undefined, viaRows: boolean): Setting {
  const spec = childTableSpec(table);
  const words = spec && (area ? listWordsOf({ change: area }, spec) : listWordsOf({ kind: kind as NewKind }, spec));
  return {
    id: `${owner}/${table}`,
    owner,
    kind,
    area,
    table,
    list: table,
    control: 'list',
    typed: !!typedKey || !viaRows,
    record: viaRows ? 'lists' : undefined,
    fieldKeys: viaRows ? [...(typedKey ? [typedKey] : []), table] : [],
    label: words?.label ?? humanizeColumn(table),
    labelSource: spec && childTableLabelByHand(table) ? 'hand' : 'machine',
    hint: words?.hint ?? spec?.hint,
  };
}

/**
 * The inputs of a civilization's effects during play that run as a script (core/gameplay.ts `RULE_INPUTS`), on a new
 * civilization and on a change to a game one: stored on the rule (`record` 'ext.gameplayRules', `key` `<kind>.<input>`),
 * keyed `ext.gameplayRules.<kind>.<input>` for validation and "Go to", counted by the script method of the catalogue
 * (its table is the script, `.lua`). The effects the game's tables give are the item's own columns and lists, indexed
 * with them.
 */
function scriptEffectSettings(owner: string, area?: TweakTarget): Setting[] {
  return SCRIPT_KINDS.flatMap((kind) =>
    RULE_INPUTS[kind].map((input): Setting => {
      const words = inputWords(kind, input.key);
      return {
        id: `${owner}/gameplay:${kind}.${input.key}`,
        owner,
        kind: area ? 'tweak' : 'civilization',
        area,
        table: '.lua',
        control: 'dedicated',
        typed: false,
        record: 'ext.gameplayRules',
        key: `${kind}.${input.key}`,
        fieldKeys: [inputField(kind, input.key)],
        valueKind: input.kind === 'number' ? 'number' : input.kind === 'flag' ? 'flag' : 'select',
        label: words.label,
        labelSource: 'hand',
        hint: words.hint,
      };
    })
  );
}

/**
 * Every kind of new item, those with no change area of their own included
 * (a Great Work and a religion, a leaning of every computer player): read from the registry, so a kind added later is indexed
 * with no list to edit.
 */
const NEW_KINDS: readonly ComponentKind[] = COMPONENT_KINDS.filter((k) => k !== 'tweak');

/**
 * An item's recordings written outside its own row's columns, each a setting of its `assets` keyed by place, as a new
 * civilization's peace and war music are: its two background-sound recordings
 * on the map, which share the one column they are written to (WorldSoundscapeAudioScript names the soundscape of both);
 * a unit's selection sounds (its UnitGameplay2DScripts row); a game leader's background sound in diplomacy (a 2D sound
 * found by the leader's Type). A new civilization's leader sound is one of its parts (civilizationParts).
 */
const RECORDING_TABLES: Readonly<Record<string, string | undefined>> = {
  ambience: undefined, ambienceSound: undefined, selectSound: 'UnitGameplay2DScripts', firstSelectSound: 'UnitGameplay2DScripts', leaderAmbience: 'Audio_2DSounds',
};
function recordingSettings(owner: string, kind: ComponentKind, table: string, area: TweakTarget | undefined): Setting[] {
  if (!area && kind === 'civilization') return [];
  return audioPlaces(area ?? kind, area ? 'existing' : 'new')
    .filter((a) => a.place in RECORDING_TABLES)
    .map((a) => {
      const own = RECORDING_TABLES[a.place] ?? table;
      return {
        id: `${owner}/${own}.${a.column}#${a.place}`, owner, kind, ...(area ? { area } : {}), table: own, column: a.column,
        control: 'featured' as const, typed: false, record: 'assets' as const, key: a.place, fieldKeys: [assetKey(a.place)],
        label: a.label, labelSource: 'hand' as const, hint: a.hint,
      };
    });
}

/**
 * The global rules: one box each of a change to the game's rules (`defines`), for every rule the Game rules page browses
 * (ruleTopics.ts BROWSE_RULES; not the ones the game sets after loading, which are their own area). Its words are the
 * page's: its title, its whole hint, and the preview says it by the same title (ruleTitleByName).
 */
function ruleSettings(): Setting[] {
  const owner = 'tweak:defines';
  return BROWSE_RULES.map((rule) => ({
    id: `${owner}/Defines.${rule.name}`,
    owner,
    kind: 'tweak' as const,
    area: 'defines' as const,
    table: 'Defines',
    column: rule.name,
    control: 'box' as const,
    typed: false,
    record: 'columns' as const,
    fieldKeys: [rule.name],
    valueKind: Number.isFinite(Number(rule.value)) ? ('number' as const) : ('text' as const),
    label: ruleTitle(rule),
    said: ruleTitleByName(rule.name),
    labelSource: ruleTitleSource(rule.name) === 'hand' ? ('hand' as const) : ('generated' as const),
    hint: ruleHint(rule, { game: true }),
  }));
}

/** A new resource scattered over the map (core/resourceScatter.ts): its one number, off when absent; written as a script. */
function scatterSetting(): Setting {
  const words = fieldLabel('resource', SCATTER_FIELD)!;
  return {
    id: 'resource/script:scatter', owner: 'resource', kind: 'resource', table: '.lua', control: 'dedicated', typed: false, record: 'field',
    fieldKeys: [SCATTER_FIELD], valueKind: 'number', spec: { column: SCATTER_FIELD, ...words, ...SCATTER_LIMITS }, label: words.label, labelSource: 'hand', hint: words.hint,
  };
}

/** "This name is plural" of a kind that has it (core/pluralName.ts): `Plurality` on its name's text row. */
function pluralSetting(kind: ComponentKind): Setting[] {
  const box = layoutWords(kind as NewKind, 'new').plural;
  if (!box) return [];
  return [{
    id: `${kind}/Language_en_US.Plurality`, owner: kind, kind, table: 'Language_en_US', column: 'Plurality', control: 'dedicated', typed: false, record: 'field',
    fieldKeys: [box.key], valueKind: 'flag', label: box.label, labelSource: 'hand', hint: box.hint,
  }];
}

let cache: readonly Setting[] | undefined;

/** Every setting the app can write, new items first (by kind), then changes (by area); built once. */
export function allSettings(): readonly Setting[] {
  if (cache) return cache;
  const out: Setting[] = [];
  const areas = TWEAK_TARGETS.filter((t) => t.target !== 'defines');
  const kinds = [...new Set([...areas.map((a) => AREA_KIND[a.target]).filter((k): k is ComponentKind => !!k), ...NEW_KINDS])];
  for (const kind of kinds) {
    out.push(...newItemBoxes(kind));
    out.push(...pluralSetting(kind));
    const own = kindTable(kind);
    if (own) out.push(...recordingSettings(kind, kind, own, undefined));
    const lists = allChildTableSpecs().filter((s) => s.kinds.includes(kind));
    for (const s of lists) out.push(listSetting(kind, kind, s.table, undefined, s.editField && s.editField !== s.table ? s.editField : undefined, true));
    if (kind === 'resource') out.push(scatterSetting());
    if (kind === 'civilization') {
      out.push(...civilizationColumns(new Set(lists.map((s) => s.table))));
      out.push(...civilizationParts(new Set(out.map((s) => s.id))));
      out.push(...scriptEffectSettings('civilization'));
    }
  }
  for (const a of areas) {
    const owner = `tweak:${a.target}`;
    const boxes = changeBoxes(a);
    out.push(...boxes);
    // Its pictures (a game wonder's picture). A picture over a column that also has a pick of the game's own (a game
    // victory's end screen) is a setting of its own, named by its place.
    const ids = new Set(boxes.map((s) => s.id));
    out.push(
      ...pictureSettings(owner, 'tweak', a.table, areaAssets(a.target, 'existing'), layoutWords(a.target, 'change'), a.target).map((s) =>
        ids.has(s.id) ? { ...s, id: `${s.id}#${s.key}` } : s
      )
    );
    out.push(...recordingSettings(owner, 'tweak', a.table, a.target));
    for (const t of a.childTables) out.push(listSetting(owner, 'tweak', t.table, a.target, undefined, true));
    if (areaSpec(a.target, 'existing').ext.includes('gameplayRules')) out.push(...scriptEffectSettings(owner, a.target));
  }
  out.push(...ruleSettings());
  cache = Object.freeze(out);
  return cache;
}
