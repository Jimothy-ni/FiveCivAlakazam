/**
 * One declarative spec per area: what an item edit of the area holds besides its columns and lists,
 * so every reader takes it from one place instead of a copy per kind. Here: its texts (by the column of its row the
 * game reads them from) and its images (by place). Validation (stray words and images), the editor layouts
 * (editorLayout.ts) and a change's generator, catalogue and checks (its new name and description, `changeText`) read
 * it. A change's texts are its area's (`TweakTargetInfo`: its name, help and other text columns). Browser-safe, no
 * React.
 */

import { BROWSE_RULES } from './ruleTopics';
import { audioPlaces } from '../art/audio';
import { isFitKey, pictureKindOf, PICTURES } from '../art/pictures';
import type { NewKind, Texts, TweakTarget } from '../types';
import { helpTextColumn, textOf } from '../types';
import { DB_TABLE_COLUMNS } from './civ5db.generated';
import { knownTableColumns } from './catalog';
import { tweakExtraGroups, tweakTargetInfo } from './tweaks';
import { TABLE_FIELDS, columnGroupColumns, ownBoxColumns } from './tableFields';
import { MANAGED_COLUMNS } from './managedColumns';
import { listPlaces, type ListPlace } from './listPlacement';
import { copiedChildTables } from './cloneCoverage';
import { kindTable } from '../kindTables';
import { PICTURED_KINDS } from './greatWorks';
import { CONGRESS_PICTURES } from './victoryCongressWords';
import { statusBarColumn } from './leftOutTables';

/** Whether a picture at `place` has a fit choice (art/pictures.ts). */
const hasFit = (place: string): boolean => {
  const kind = pictureKindOf(place);
  return !!kind && !PICTURES[kind].ownShape;
};

/**
 * A text of an area: the column the game reads it from (its box is keyed `texts.<column>`, types.ts `textKey`). `via`
 * is the column the game reads when it reaches the words another way (a civilization's Civilopedia page: its
 * CivilopediaTag). `role`: a change's new name (`name`, its area's name column) or new description (`help`).
 */
interface AreaText {
  column: string;
  via?: string | undefined;
  role?: 'name' | 'help' | undefined;
}

/** An image of an area: its place in `assets` (its box is keyed `assets.<place>`) and the column it is written to. */
export interface AreaAsset {
  place: string;
  column: string;
  /** Drawn into the mod only while a column of the item's row holds a value (a Great Work's picture: a painting's). */
  onlyWhen?: { column: string; values: readonly string[] } | undefined;
  /** An icon of a change (not a full picture): how it is written as an icon atlas of its own. */
  icon?: AreaIcon | undefined;
  /**
   * A change's picture written to a column that depends on its game row (an influence level's bar: the side the level
   * fills, leftOutTables.ts `statusBarColumn`); `column` is then the first row's. Absent: always `column`.
   */
  columnFor?: ((row: string) => string) | undefined;
}

/** The column a change's picture at an area place is written to, for its game row. */
export const assetColumn = (a: AreaAsset, row: string | undefined): string => (row && a.columnFor ? a.columnFor(row) : a.column);

/**
 * How a change's own icon is written (generate/tweak.ts): an icon atlas made from the PNG at every size the game asks
 * for (`sizes`, a set of civ5data's ATLAS_SIZES), the row's atlas column (`AreaAsset.column`) set to it and its index
 * column to 0.
 * - `shows`: the largest size the game's own atlases of the column carry (tests/change-icons.test.ts checks it against
 *   IconTextureAtlases): a PNG smaller than it is enlarged, and validation warns.
 * - `variant`: the atlas's and files' suffix (a symbol's `ALPHA`, a flag's `FLAG`, an adopted policy's `ADOPTED`).
 * - `white`: made a white symbol from the PNG (a unit's map flag, as a new unit's is).
 * - `sharesIndexWith`: the place of the icon whose index column it shares (a civilization's symbol is read at its
 *   icon's PortraitIndex: UI/IconSupport.lua 174, CivIconHookup; a policy's adopted icon at the policy's:
 *   SocialPolicyPopup.lua 475). With that icon set, the index is 0 and this column is written too: from its own PNG,
 *   else (`withShared`) made white from the icon's PNG (`white`) or set to the icon's own atlas (`same`); the game's at
 *   0 would be another row's. Without that icon, the row's index stays the game's, so the atlas holds the PNG in every
 *   cell of a `fill` grid: it then shows at whatever index the row has.
 * - `artDefine`: a unit's icon is also written to its art definitions that carry an icon of their own
 *   (ArtDefine_UnitInfos: the Caravan's, a Great Writer's, a Worker's late-era look), which the screens may show
 *   instead of the unit's (UI.GetUnitPortraitIcon, the game's program; G354).
 */
interface AreaIcon {
  index: string;
  sizes: 'standard' | 'tech' | 'symbol' | 'adopted' | 'unitFlag';
  shows: number;
  variant?: 'ALPHA' | 'FLAG' | 'ADOPTED' | undefined;
  white?: true | undefined;
  sharesIndexWith?: string | undefined;
  withShared?: 'white' | 'same' | undefined;
  fill?: { perRow: number; perColumn: number } | undefined;
  artDefine?: true | undefined;
}

/** The columns of a table, as the game has them (the database export, or the extracted schema for the rest). */
function tableColumns(table: string | undefined): ReadonlySet<string> {
  return new Set(table ? (DB_TABLE_COLUMNS[table] ?? knownTableColumns(table) ?? []) : []);
}

/** The table a new item of a kind is a row of. */
function newTable(k: NewKind): string | undefined {
  return k === 'civilization' ? 'Civilizations' : kindTable(k);
}

/**
 * A new item's texts, from the columns its table has (its name is its `name`, written to its name column). The one
 * source its editor's text boxes are checked against (tests/editor-layout.test.tsx), so the two cannot drift.
 */
function newTexts(k: NewKind): AreaText[] {
  if (k === 'civilization') {
    return [
      { column: 'Description' },
      { column: 'Adjective' },
      // Its Civilopedia page is reached through its CivilopediaTag (<tag>_TEXT_1), as every game civilization's is.
      { column: 'Civilopedia', via: 'CivilopediaTag' },
      { column: 'DawnOfManQuote' },
    ];
  }
  // An era's short name, as the Culture Overview's Great Works name it; its other words come from its name.
  if (k === 'era') return [{ column: 'ShortDescription' }];
  const cols = tableColumns(newTable(k));
  const help = helpTextColumn(k);
  const candidates: AreaText[] = [
    { column: help },
    ...(k === 'unit' || k === 'building' ? [{ column: 'Strategy' }] : []),
    // A unit's extra line in its production tooltip (InfoTooltipInclude.lua 89-93).
    ...(k === 'unit' ? [{ column: 'Requirements' }] : []),
    { column: 'Civilopedia' },
    // A Great Work's words, shown when it is opened.
    ...(k === 'building' || k === 'technology' || k === 'greatWork' ? [{ column: 'Quote' }] : []),
    // A building's theming tip while its Great Works are not themed (CvCultureClasses.cpp 4800-4806).
    ...(k === 'building' ? [{ column: 'ThemingBonusHelp' }] : []),
    ...(k === 'cityState' ? [{ column: 'Adjective' }] : []),
    // A victory's Hall of Fame line.
    ...(k === 'victory' ? [{ column: 'VictoryStatement' }] : []),
    // What your advisor says while a leaning of every computer player is on.
    ...(k === 'aiLeaning' ? [{ column: 'AdvisorCounsel' }] : []),
  ];
  // A belief's help is its Description, which is a column it has; any other help text needs a Help column. A text its
  // table fields hide with the game's reason (no screen shows a victory's Civilopedia) is none.
  const hidden = new Set((TABLE_FIELDS[newTable(k) ?? '']?.hidden ?? []).map((h) => h.column));
  return candidates.filter((t) => cols.has(t.column) && !hidden.has(t.column));
}

/** A building's wonder picture: new, or a change to a game wonder (art/pictures.ts `wonderSplash`). */
const WONDER_SPLASH: AreaAsset = { place: 'wonderSplash', column: 'WonderSplashImage' };

/** A new item's images, from the columns its table has. */
function newAssets(k: NewKind): AreaAsset[] {
  if (k === 'civilization') {
    return [
      { place: 'icon', column: 'IconAtlas' },
      { place: 'alphaIcon', column: 'AlphaIconAtlas' },
      { place: 'dawnOfMan', column: 'DawnOfManImage' },
      { place: 'map', column: 'MapImage' },
    ];
  }
  // A Great Work's own picture: the Great Work's Image, a file of its own (art/pictures.ts `painting`).
  if (k === 'greatWork') return [{ place: 'image', column: 'Image', onlyWhen: { column: 'GreatWorkClassType', values: PICTURED_KINDS } }];
  return [
    ...(tableColumns(newTable(k)).has('IconAtlas') ? [{ place: 'icon', column: 'IconAtlas' }] : []),
    // A world wonder's picture when it is finished (art/pictures.ts); offered while it is one, or once set.
    ...(k === 'building' ? [WONDER_SPLASH] : []),
    // A unit's symbol on its map flag; without one it is made from the icon.
    ...(k === 'unit' ? [{ place: 'flag', column: 'UnitFlagAtlas' }] : []),
    // A World Congress special session's announcement picture and a project's picture.
    ...(k === 'leagueSession' || k === 'leagueProject' ? [{ place: CONGRESS_PICTURES[k].place, column: CONGRESS_PICTURES[k].column }] : []),
  ];
}

/**
 * Whether a new item's image at `place` is drawn into the mod: its area has the place, and the item's row holds the
 * value the place asks for (`onlyWhen`: a Great Work that opens a page with a picture, not an artifact). The one source the generator, the
 * editor (which shows the picker) and validation read.
 */
export function assetDrawn(c: { area: NewKind; columns: Readonly<Record<string, unknown>> }, place: string): boolean {
  const a = areaAssets(c.area, 'new').find((x) => x.place === place);
  return !!a && (!a.onlyWhen || a.onlyWhen.values.includes(String(c.columns[a.onlyWhen.column] ?? '')));
}

/**
 * A new civilization's leader's images (`ext.leader.assets`, by place): its portrait, and its own still scene, the
 * picture shown in diplomacy instead of a borrowed leader's scene (Leaders.ArtDefineTag names the scene file written
 * for it; art/pictures.ts `leaderScene`).
 */
export const LEADER_ASSETS: readonly AreaAsset[] = [
  { place: 'icon', column: 'IconAtlas' },
  { place: 'scene', column: 'ArtDefineTag' },
];

const NEW_TEXTS = new Map<NewKind, AreaText[]>();
const NEW_ASSETS = new Map<NewKind, AreaAsset[]>();

/** The texts an item edit of an area holds: a new item's, or a change's (its new name, description and other texts). */
export function areaTexts(area: NewKind | TweakTarget, mode: 'new' | 'existing'): readonly AreaText[] {
  if (mode === 'new') {
    const k = area as NewKind;
    if (!NEW_TEXTS.has(k)) NEW_TEXTS.set(k, newTexts(k));
    return NEW_TEXTS.get(k)!;
  }
  if (area === 'defines') return [];
  const info = tweakTargetInfo(area as TweakTarget);
  return [
    ...(info.textColumn ? [{ column: info.textColumn, role: 'name' as const }] : []),
    ...(info.helpColumn ? [{ column: info.helpColumn, role: 'help' as const }] : []),
    ...(info.textColumns ?? []).map((t) => ({ column: t.column })),
  ];
}

/**
 * A change's words for its new name (`name`: its area's name column) or new description (`help`: its help column), ''
 * when it has none: read through the area spec's texts, the one source of which column is which.
 */
export function changeText(c: { area: TweakTarget; texts: Texts }, role: 'name' | 'help'): string {
  const column = changeTextColumn(c.area, role);
  return column ? textOf(c, column) : '';
}

/** The column of a change's new name or new description in an area (undefined when the area has none). */
export function changeTextColumn(area: TweakTarget, role: 'name' | 'help'): string | undefined {
  return areaTexts(area, 'existing').find((t) => t.role === role)?.column;
}

/**
 * The icons a change to a game row may take, from the columns of its area's table (one rule for every area, no list
 * per area): its icon where the table has IconAtlas and an index for it (PortraitIndex, or IconIndex for a button),
 * a civilization's symbol (AlphaIconAtlas) and a unit's map flag (UnitFlagAtlas, UnitFlagIconOffset). Every table a
 * change area edits that has one of them: docs/reference/game-code/pictures.md, "A change's own icons".
 */
function changeIcons(table: string): AreaAsset[] {
  const cols = tableColumns(table);
  const out: AreaAsset[] = [];
  const index = cols.has('PortraitIndex') ? 'PortraitIndex' : cols.has('IconIndex') ? 'IconIndex' : undefined;
  if (cols.has('IconAtlas') && index) {
    out.push({
      place: 'icon',
      column: 'IconAtlas',
      icon: { index, sizes: table === 'Technologies' ? 'tech' : 'standard', shows: SMALLER_ICONS[table] ?? 256, ...(cols.has('UnitArtInfo') ? { artDefine: true as const } : {}) },
    });
  }
  if (cols.has('AlphaIconAtlas') && index === 'PortraitIndex') {
    // Every civilization of the game the change area offers has its PortraitIndex below 25 (tests/change-icons.test.ts).
    out.push({ place: 'alphaIcon', column: 'AlphaIconAtlas', icon: { index, sizes: 'symbol', shows: 128, variant: 'ALPHA', sharesIndexWith: 'icon', withShared: 'white', fill: { perRow: 5, perColumn: 5 } } });
  }
  if (cols.has('IconAtlasAchieved') && index === 'PortraitIndex') {
    // Every policy of the game has its PortraitIndex below 64 (tests/change-icons.test.ts), the game's own 8x8 grid.
    out.push({ place: 'adoptedIcon', column: 'IconAtlasAchieved', icon: { index, sizes: 'adopted', shows: 64, variant: 'ADOPTED', sharesIndexWith: 'icon', withShared: 'same', fill: { perRow: 8, perColumn: 8 } } });
  }
  if (cols.has('UnitFlagAtlas') && cols.has('UnitFlagIconOffset')) {
    out.push({ place: 'flag', column: 'UnitFlagAtlas', icon: { index: 'UnitFlagIconOffset', sizes: 'unitFlag', shows: 32, variant: 'FLAG', white: true } });
  }
  return out;
}

/**
 * The tables whose icons the game shows smaller than 256 (the largest size of the game's own atlases of the column:
 * IconTextureAtlases): unit action buttons at 64, game speeds and difficulty levels at 128.
 */
const SMALLER_ICONS: Readonly<Record<string, number>> = { Commands: 64, InterfaceModes: 64, Missions: 64, Automates: 64, Worlds: 128, Builds: 64, GameSpeeds: 128, HandicapInfos: 128 };

/**
 * The pictures a change to a game row may take besides its icons (art/pictures.ts): a wonder's, a civilization's map
 * and Dawn of Man pictures, a leader's still scene.
 */
const CHANGE_PICTURES: Partial<Record<TweakTarget, readonly AreaAsset[]>> = {
  building: [WONDER_SPLASH],
  civilization: [
    { place: 'map', column: 'MapImage' },
    { place: 'dawnOfMan', column: 'DawnOfManImage' },
  ],
  leader: [{ place: 'scene', column: 'ArtDefineTag' }],
  // A game victory's end-screen picture, a game session's announcement, a game project's picture.
  victory: [{ place: 'victoryPicture', column: 'VictoryBackground' }],
  leagueSession: [{ place: CONGRESS_PICTURES.leagueSession.place, column: CONGRESS_PICTURES.leagueSession.column }],
  leagueProject: [{ place: CONGRESS_PICTURES.leagueProject.place, column: CONGRESS_PICTURES.leagueProject.column }],
  // Left-out tables (./leftOutTables.ts; art/pictures.ts gives each its size): a Great Work slot's two, a kind of
  // city-state's three, an influence level's backdrop and the bar of the side the level fills.
  greatWorkSlot: [
    { place: 'slotFilled', column: 'FilledIcon' },
    { place: 'slotEmpty', column: 'EmptyIcon' },
  ],
  cityStateKind: [
    { place: 'kindIcon', column: 'TraitIcon' },
    { place: 'kindTitle', column: 'TraitTitleIcon' },
    { place: 'kindBackground', column: 'BackgroundImage' },
  ],
  cityStateStatus: [
    { place: 'statusIcon', column: 'StatusIcon' },
    { place: 'statusBar', column: 'PositiveStatusMeter', columnFor: statusBarColumn },
  ],
};

const CHANGE_ASSETS = new Map<TweakTarget, AreaAsset[]>();

/** The images an item edit of an area holds (a change: its icons, then the pictures above). */
export function areaAssets(area: NewKind | TweakTarget, mode: 'new' | 'existing'): readonly AreaAsset[] {
  if (mode !== 'new') {
    const t = area as TweakTarget;
    if (!CHANGE_ASSETS.has(t)) CHANGE_ASSETS.set(t, [...(t === 'defines' ? [] : changeIcons(tweakTargetInfo(t).table)), ...(CHANGE_PICTURES[t] ?? [])]);
    return CHANGE_ASSETS.get(t)!;
  }
  const k = area as NewKind;
  if (!NEW_ASSETS.has(k)) NEW_ASSETS.set(k, newAssets(k));
  return NEW_ASSETS.get(k)!;
}

/**
 * The columns of its row a change's own icons write, as they are set (its atlas columns and their index columns): an
 * icon wins over a pick that sets the same columns (a command's "Button picture", whose box then says it is not used),
 * and over a value an older file holds for one of them. A symbol that shares its index with an icon not set writes only
 * its atlas column (the index stays the game's).
 */
export function ownIconColumns(c: { area: TweakTarget; assets: Readonly<Record<string, string>> }): Set<string> {
  return new Set([...ownIconColumnsByPlace(c).values()].flatMap((cols) => [...cols]));
}

/** {@link ownIconColumns} by the place that writes each (an icon's, a symbol made white from it: the symbol's place). */
export function ownIconColumnsByPlace(c: { area: TweakTarget; assets: Readonly<Record<string, string>> }): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  if (c.area === 'defines') return out;
  for (const a of areaAssets(c.area, 'existing')) {
    const icon = a.icon;
    if (!icon) continue;
    const shared = icon.sharesIndexWith ? !!c.assets[icon.sharesIndexWith] : false;
    // Its own PNG, or one made from the icon it shares its index with (a symbol, an adopted policy's icon).
    if (!c.assets[a.place] && !(shared && icon.withShared)) continue;
    const cols = new Set([a.column]);
    if (!icon.sharesIndexWith || shared) cols.add(icon.index);
    out.set(a.place, cols);
  }
  return out;
}

/**
 * The words an item holds for a text its area does not have, and the images it holds at a place its area has none:
 * a hand edit or another version of the app. They are not written; validation says so, with a field
 * (`texts.<column>`, `assets.<place>`) the editor shows with Remove.
 */
export function strayParts(c: { area: NewKind | TweakTarget; row: object; texts: Record<string, unknown>; assets: Record<string, unknown> }): { texts: string[]; assets: string[] } {
  const mode = 'existing' in c.row ? 'existing' : 'new';
  const texts = new Set(areaTexts(c.area, mode).map((t) => t.column));
  const places = new Set(areaAssets(c.area, mode).map((a) => a.place));
  for (const slot of audioPlaces(c.area, mode)) places.add(slot.place);
  return {
    texts: Object.entries(c.texts).filter(([col, w]) => !texts.has(col) && !(typeof w === 'string' && !w.trim())).map(([col]) => col),
    // A picture's fit (`<place>.fit`, art/pictures.ts) belongs to a picture place the area has, of a kind that has a
    // fit (a painting keeps its own shape, so it has none).
    assets: Object.keys(c.assets).filter((p) => !places.has(p) && !(isFitKey(p) && places.has(p.slice(0, -'.fit'.length)) && hasFit(p.slice(0, -'.fit'.length)))),
  };
}

/**
 * One area's whole spec: everything an item edit of the area holds, gathered from the one registry that owns each part.
 * The app asks it for an area's table and its own parts (settings.ts, editorLayout.ts); the rest is here for the tests
 * that hold the editors and the export against it:
 * - `table`: its own game table;
 * - `columns`: the columns its boxes edit (a new item's groups and own boxes; a change's stat boxes and groups, less
 *   the ones the area hides) — their words, limits and choices are `columnWords` (tableFields);
 * - `lists`: its lists, where each is placed (tab, fold, part: listPlacement / changeListPlacement);
 * - `texts` and `assets`: its words by column and its images by place (above);
 * - `copies`: the lists a new one copies from its base (cloneCoverage), none for a change (it keeps the game's rows);
 * - `ext`: its own parts, which no column, list, text or image holds.
 * Two things say for themselves which areas they are for, and import this module or what does: the rules over an item as
 * it ends (validate/itemRules.ts, `areas`) and the columns its own parts write (itemView.ts `HOOK_COLUMNS`).
 */
interface AreaSpec {
  area: NewKind | TweakTarget;
  mode: 'new' | 'existing';
  table: string | undefined;
  columns: readonly string[];
  lists: readonly ListPlace[];
  texts: readonly AreaText[];
  assets: readonly AreaAsset[];
  recordings: ReturnType<typeof audioPlaces>;
  copies: readonly string[];
  ext: readonly string[];
}

/** An area's own parts (`ext`), by what each is: a new item's by its kind, every change's (`tweak`), and a change area's own (`tweak:<area>`). */
const EXT_FIELDS: Readonly<Partial<Record<NewKind | 'tweak' | `tweak:${TweakTarget}`, readonly string[]>>> = {
  civilization: ['leader', 'ability', 'primaryColor', 'secondaryColor', 'borrowArtFromCiv', 'borrowSceneFromLeader', 'leaderMusic', 'gameplayRules'],
  // (`classColumns`: another mod's settings of its own kind, otherModItems.ts.)
  unit: ['availability', 'classColumns'],
  building: ['availability', 'classColumns'],
  improvement: ['availability', 'builderUnits', 'prereqTech', 'buildTime', 'buildGoldCost', 'buildGoldPerImprovement', 'buildWhileEmbarked', 'resourceTypes', 'buildStyle', 'resourceYields', 'buildKeys'],
  // Rows of another mod's list: whose, and which.
  otherModList: ['mod', 'table'],
  technology: ['leadsTo'],
  // Scattered over the map as a new game starts (core/resourceScatter.ts).
  resource: ['scatterPerCivilization'],
  // Who a leaning of every computer player is for.
  aiLeaning: ['who'],
  promotion: ['noPrereqOr'],
  tweak: ['noPrereqOr', 'ruleFilter'],
  // A game civilization's effects during play (core/gameplay.ts), drawn by its change hook (tweaks.ts `changeHooks`).
  'tweak:civilization': ['gameplayRules'],
};

/** The spec of an area, new or a change. */
export function areaSpec(area: NewKind | TweakTarget, mode: 'new' | 'existing'): AreaSpec {
  const kind: NewKind | 'tweak' = mode === 'new' ? (area as NewKind) : 'tweak';
  const table = mode === 'new' ? kindTable(area as NewKind) : area === 'defines' ? undefined : tweakTargetInfo(area as TweakTarget).table;
  const fields = table ? TABLE_FIELDS[table] : undefined;
  let columns: string[] = [];
  if (mode === 'new' && table) columns = [...new Set([...(fields ? columnGroupColumns(fields.groups) : []), ...ownBoxColumns(table)])];
  if (mode === 'existing' && area !== 'defines') {
    const info = tweakTargetInfo(area as TweakTarget);
    const hidden = new Set(info.hidden.map((h) => h.column));
    const managed = MANAGED_COLUMNS[info.table] ?? new Set<string>();
    const groups = fields ? columnGroupColumns(fields.groups).filter((c) => !managed.has(c) && info.columns.includes(c)) : [];
    columns = [...new Set([...info.quickFields.map((q) => q.column), ...columnGroupColumns(tweakExtraGroups(info.target)), ...groups, ...(info.columnSets ?? []).flatMap((s) => s.columns)])].filter((c) => !hidden.has(c));
  }
  // The game's rules: one box per rule the Game rules page browses, as the settings index lists them.
  if (mode === 'existing' && area === 'defines') columns = BROWSE_RULES.map((r) => r.name);
  return {
    area,
    mode,
    table,
    columns,
    lists: listPlaces(area, mode === 'new' ? 'new' : 'change'),
    texts: areaTexts(area, mode),
    assets: areaAssets(area, mode),
    recordings: audioPlaces(area, mode),
    copies: mode === 'new' ? copiedChildTables(area as NewKind, false).copied.map((t) => t.table) : [],
    ext: kind === 'tweak' ? [...EXT_FIELDS.tweak!, ...(EXT_FIELDS[`tweak:${area as TweakTarget}`] ?? [])] : EXT_FIELDS[kind] ?? [],
  };
}
