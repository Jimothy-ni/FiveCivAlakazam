/**
 * Base-game tweak generator.
 *
 * Tweaks edit rows the game already has, so they are plain SQL UPDATEs (plus
 * the rows they add to or remove from the row's lists, `lists`: free
 * promotions, a building's yields and free units among them since format 7).
 * No cloning, no new identifiers, no Lua: if the row is missing (undeclared
 * DLC), the UPDATE is a no-op.
 */

import { calendarWords, editsCalendar, isCalendarLine, itemCalendar, startYearOf } from '../schema/gameSpeedCalendar';
import { rewardGivesWords } from '../validate/ruinAndWonderRules';
import { importedLeaderScene } from '../packPlan';
import type { ChildRow, TweakComponent } from '../types';
import { assetKey, textOf } from '../types';
import { changeIconWords, fieldLabel } from '../schema/fieldLabels';
import { atlasName, dbFragment, modMark, ownFileName, toFileFragment, txtKey } from '../ids';
import { andList, plural, withArticle, messageHead, quotedName } from '../format';
import { gameNameIsPlural } from '../pluralName';
import { renderSqlScript, sqlLiteral, sqlQuote, updateStatement } from '../emit/sql';
import type { SqlValue } from '../emit/ops';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../schema/tableFields/promotions';
import { effectivePrereqOr, prereqOrClears, rowPrereqOr } from '../schema/promotionPrereqOr';
import { baseRow } from '../schema/baseRows';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { addedBy, changesBefore, changesTo, childTableSpec, gameRowsAfterChanges, describeMirroredRow, listParentOf, mirroredRowsFrom } from '../schema/childTables';
import type { ChildTableSpec } from '../schema/childTables';
import { changeTextWords } from '../schema/editorLayout';
import { AREA_KIND, columnSetChoice, commonDefine, DEFINE_BY_NAME, rowKeyWhere, tweakExtraGroups, tweakRowLabel, tweakRowName, tweakTargetInfo, type TweakTargetInfo } from '../schema/tweaks';
import { areaAssets, assetColumn, changeText, ownIconColumns, type AreaAsset } from '../schema/areas';
import { ATLAS_SIZES, RESOURCE_USAGE_BY_CLASS } from '../schema/civ5data';
import { changePictureName, fitWords, leaderSceneXml, pictureFitOf, pictureKindOf, sizeWords, type PictureKind } from '../art/pictures';
import { groupSpecs } from '../schema/tableFields/types';
import { areaWrites } from './areaWrites';
import { addAmbience, addAudio, unitSelectionSql } from './audio';
import { asGameParagraphs } from '../vendor/domains/civ5/game-text';
import { addIconAtlas, FIVE_CAM_STAMP, hasGameName, nameOf, columnChangeWords, markWorded, pushExplain, quoted, staysSame, theNameOf, pictureJob, viewsOfCtx, type Ctx, type GeneratedTextFile } from './shared';
import { itemView } from '../itemView';
import { EFFECT_COLUMNS, gameResolution, PICK_WORDS, resolutionPick, YES_OR_NO } from '../schema/resolutions';
import { LEAGUE_NAME_BLANKS, leagueNameText, leagueNameWords } from '../schema/worldCongress';
import { processHelpText, resolutionHelpText } from '../modTexts';
import { isLeagueProcess } from '../schema/childTables/processes';
import { routeSpeedWords } from '../schema/routes';
import { childRowsSql } from './childRows';
import { gameColumnsOnly } from '../otherMods';
import { otherModFiles } from './otherMods';
import { ruleTitleByName } from '../schema/ruleTopics';

/** Whether a change adds or removes rows of a list. */
const editsList = (c: TweakComponent, table: string) => (c.lists?.[table]?.added?.length ?? 0) + (c.lists?.[table]?.removed?.length ?? 0) > 0;


/**
 * "Combat strength 8 → 12": a column a change sets, through the one formatter (columnChangeWords):
 * its label, the game's value when it is known, and the new one. A column the game's row leaves empty (dropped
 * from the base row) was "none". A picker the area offers with choices of its own (a specialist's Great Person, a
 * civilization's colours) names the value as that picker does. `staysSame`: set to what the game has.
 */
function changeLine(ctx: Ctx, info: TweakTargetInfo, targetType: string, column: string, value: string | number | boolean | null): { line: string; staysSame: boolean } {
  const base = baseRow(info.table, targetType);
  const empty = !!base && !(column in base) && column in (BASE_MAIN[info.table]?.usual ?? {});
  const was = base && column in base ? base[column] : empty ? null : undefined;
  const own = tweakExtraGroups(info.target).flatMap(groupSpecs).find((x) => x.column === column);
  return {
    line: columnChangeWords(ctx, info.table, column, was, value, { choices: own && 'choices' in own ? own.choices : undefined }),
    staysSame: staysSame(ctx, info.table, column, was, value),
  };
}

/** The start of every text key a change writes: the row, then the change's own name, so two changes to one row never write the same key; namespaced by the project prefix. */
function tweakTextKeyBase(ctx: Ctx, tweak: TweakComponent): string {
  return `${ctx.prefix ? `${ctx.prefix}_` : ''}${tweak.row.existing}_${dbFragment(tweak)}`;
}

/**
 * A change's picture file, by kind: `<kind>Tweak_<change>.dds` after the mod's mark (ids.ts `ownFileName`): two mods that
 * each change a game leader never import files of one name. (Two mods changing the same leader's ArtDefineTag is a
 * different matter: the one loaded last wins, as for any column.)
 */
// A painting is not among them: a change to a game Great Work takes no picture of its own (only a new one does).
const CHANGE_PICTURE_FILE: Readonly<Partial<Record<PictureKind, (file: string, guid: string) => string>>> = {
  wonderSplash: (file, guid) => `${ownFileName(guid, `WonderSplashTweak_${file}`)}.dds`,
  map: (file, guid) => `${ownFileName(guid, `MapTweak_${file}`)}.dds`,
  dawnOfMan: (file, guid) => `${ownFileName(guid, `DOMTweak_${file}`)}.dds`,
  leaderScene: (file, guid) => `${ownFileName(guid, `LeaderSceneTweak_${file}`)}.dds`,
  // Those the item view names too (art/pictures.ts `changePictureName`).
  ...Object.fromEntries(
    (['sessionSplash', 'projectSplash', 'victoryBackground', 'slotFilled', 'slotEmpty', 'kindIcon', 'kindTitle', 'kindBackground', 'statusIcon', 'statusBar'] as const).map((k) => [k, (file: string, guid: string) => changePictureName(k, file, guid)!])
  ),
};

/**
 * A change's icon atlas: `ATLAS_TWEAK_<mod mark>_<row>_<change>` (with `__ALPHA` or `__FLAG`), and its files' name,
 * `IconTweak_<change>` (`__Alpha`, `__Flag`, `__Adopted`; every variant its own, so two icons of one change never share
 * a file). The atlas carries the mod's mark as the files do: two mods that change the same row never write one atlas
 * (IconTextureAtlases holds one row per atlas and size).
 */
function changeIconNames(ctx: Ctx, tweak: TweakComponent, icon: NonNullable<AreaAsset['icon']>): { atlas: string; name: string } {
  const atlas = atlasName(`TWEAK_${modMark(ctx.project.properties.guid)}_${tweak.row.existing}_${dbFragment(tweak)}`, icon.variant);
  const suffix = icon.variant === 'ALPHA' ? '__Alpha' : icon.variant === 'FLAG' ? '__Flag' : icon.variant === 'ADOPTED' ? '__Adopted' : '';
  return { atlas, name: `IconTweak_${toFileFragment(tweak)}${suffix}` };
}

/**
 * A change's own icons (areas.ts `changeIcons`): each an atlas of its own at every size its kind takes, the row's atlas
 * column set to it and its index column to 0. A column read at its icon's index (a symbol, an adopted policy's icon)
 * is written with that icon: its own PNG, else made white from the icon's or set to the icon's atlas; alone, the index
 * stays the game's and the atlas holds it in every cell. A unit's icon goes to its art definitions with an icon of
 * their own too. Returns the columns to set, the statements after the row's, the preview's words and the files.
 */
function changeIcons(ctx: Ctx, tweak: TweakComponent): { sets: Record<string, SqlValue>; after: string[]; words: string[]; files: string[] } {
  const sets: Record<string, SqlValue> = {};
  const after: string[] = [];
  const words: string[] = [];
  const files: string[] = [];
  if (tweak.area === 'defines') return { sets, after, words, files };
  const atlasOf = new Map<string, string>();
  for (const a of areaAssets(tweak.area, 'existing')) {
    const icon = a.icon;
    if (!icon) continue;
    const own = tweak.assets[a.place];
    // Later-era unit art can carry an icon of its own. Follow both custom and game picture choices.
    const chosen = tweak.columns[a.column];
    const position = tweak.columns[icon.index];
    if (icon.artDefine && (own || (typeof chosen === 'string' && typeof position === 'number' && Number.isInteger(position)))) {
      const atlas = own ? changeIconNames(ctx, tweak, icon).atlas : String(chosen);
      const art = `(SELECT UnitArtInfo FROM Units WHERE Type = ${sqlQuote(tweak.row.existing)})`;
      after.push(`-- Its art definitions with an icon of their own (a late-era look) show it too.`);
      after.push(`UPDATE ArtDefine_UnitInfos SET IconAtlas = ${sqlQuote(atlas)}, PortraitIndex = ${own ? 0 : position} WHERE IconAtlas IS NOT NULL AND (Type = ${art} OR Type LIKE ${art} || '\\_%' ESCAPE '\\');`);
    }
    const sharedPlace = icon.sharesIndexWith;
    const shared = sharedPlace ? tweak.assets[sharedPlace] : undefined;
    const label = changeIconWords(tweak.area, a.place).label;
    if (!own && shared && icon.withShared === 'same') {
      // The icon's own atlas, read at the same index (0).
      const atlas = atlasOf.get(sharedPlace!);
      if (atlas) {
        sets[a.column] = atlas;
        words.push(`${label}: the same as its icon`);
      }
      continue;
    }
    let source: { kind: 'asset' | 'deriveWhite'; assetId: string } | undefined;
    if (own) source = { kind: icon.white ? 'deriveWhite' : 'asset', assetId: own };
    else if (shared && icon.withShared === 'white') source = { kind: 'deriveWhite', assetId: shared };
    if (!source) continue;
    const sizes = ATLAS_SIZES[icon.sizes];
    const fill = sharedPlace && !shared ? icon.fill : undefined;
    const { atlas, name } = changeIconNames(ctx, tweak, icon);
    atlasOf.set(a.place, atlas);
    // Its image's size is checked by validation at its picker (the icon's, for one made from the icon), so the build
    // adds no second warning, and its own warnings name that picker.
    const fileBase = addIconAtlas(ctx, { atlas, sizes, name, source, ...(fill ? { fill } : {}), promotion: tweak.area === 'promotion', sizeChecked: true, field: assetKey(own ? a.place : sharedPlace!) });
    sets[a.column] = atlas;
    if (!fill) sets[icon.index] = 0;
    files.push(...sizes.map((size) => `Art/${fileBase}_${size}.dds`));
    const made = `made at ${sizes.join(', ')} pixels`;
    if (!own) words.push(`${label}: made white from its new icon, ${made}`);
    else if (fill) words.push(`${label}: its own, ${made}; its icon stays the game’s`);
    else words.push(`${label}: its own${icon.white ? ', made white' : ''}, ${made}`);
  }
  return { sets, after, words, files };
}

/** The text key of the words in row `index` of a list a change adds to. */
const listWordsKey = (base: string, column: string, index: number) => txtKey(base, `5CAM_${column.toUpperCase()}__${index + 1}`);

export function generateTweak(ctx: Ctx, tweak: TweakComponent): GeneratedTextFile[] {
  const targetInfo = tweakTargetInfo(tweak.area);
  const file = toFileFragment(tweak);
  const statements: string[] = [];
  const summary: string[] = [];
  const unchanged: string[] = [];
  // Some changes only replace screen text, without an UPDATE on the game row.
  let wroteScreenText = false;
  const audioStart = ctx.audioJobs.length;
  // A road's or railroad's speed, after its changes (said after them).
  let routeSpeed: string | undefined;

  // A change whose value is still blank (the user added the row from the
  // dropdown but never typed a value) is treated as "not set" — emitting
  // `Combat = ''` would zero out a real column. Validation flags these so the
  // omission is never silent.
  // A column another mod adds is written after the change, in a file of its own (generate/otherMods.ts).
  const filled = Object.fromEntries(Object.entries(tweak.columns).filter(([, v]) => v !== ''));
  const changes = tweak.area === 'defines' ? filled : gameColumnsOnly(targetInfo.table, filled);
  // The picture files it writes (a game wonder's own picture), for the technical lines.
  const pictureFiles: string[] = [];
  const iconFiles: string[] = [];
  const iconAfter: string[] = [];
  const sceneFiles: GeneratedTextFile[] = [];
  // The text keys this change writes (a new name, description, other text, words in a list): the row, then the
  // change's own name, so two changes to one row never write the same key; namespaced by the project prefix.
  const textKeyBase = tweakTextKeyBase(ctx, tweak);

  if (tweak.area === 'defines') {
    for (const [name, value] of Object.entries(changes)) {
      // A rule is never set to nothing (validation says so).
      if (value === null) continue;
      const define = DEFINE_BY_NAME.get(name);
      statements.push(`-- ${name}: ${define ? `${define.value} ->` : 'set to'} ${value}`);
      statements.push(`UPDATE Defines SET Value = ${sqlLiteral(value)} WHERE Name = ${sqlQuote(name)};`);
      // A common rule is shown in its box's units (city strength in whole points, not hundredths).
      const common = commonDefine(name);
      const scale = common?.scale ?? 1;
      const words = (v: string | number | boolean) => (scale !== 1 && Number.isFinite(Number(v)) ? String(Number(v) / scale) : String(v));
      summary.push(`${ruleTitleByName(name)} ${define ? `${words(define.value)} → ` : ''}${words(value)}`);
    }
  } else {
    const rowLabel = tweakRowLabel(tweak.area, tweak.row.existing);
    const sets: Record<string, SqlValue> = { ...changes };
    // A row known by a text key (textsInPlace) keeps its key columns: words go under the game's own keys, never in them
    // (validation refuses a column set there by hand).
    if (targetInfo.textsInPlace) for (const column of [targetInfo.textColumn, targetInfo.helpColumn]) if (column) delete sets[column];
    const rename = changeText(tweak, 'name');
    const description = changeText(tweak, 'help');
    if (rename.trim() && targetInfo.textColumn) {
      // A name the game marks as a plural ("Horses") stays one: a new row without the mark would read "Ponies has".
      const isPlural = gameNameIsPlural(targetInfo.table, targetInfo.textColumn, tweak.row.existing);
      const named = (tag: string) => {
        if (isPlural) ctx.text.plural.add(tag);
        ctx.text.names.set(tag, tweak.area);
        return tag;
      };
      // Namespaced by the project prefix, so two mods renaming the same base row do not write the same text key.
      // A row known by a text key keeps it: its words go under the game's own key (screenText, below).
      if (!targetInfo.textsInPlace) {
        const key = named(txtKey(textKeyBase, '5CAM_NAME'));
        // A congress name's blanks.
        sets[targetInfo.textColumn] = tweak.area === 'leagueName' ? ctx.text.add(key, leagueNameText(rename.trim()), { words: rename.trim(), blanks: LEAGUE_NAME_BLANKS }) : ctx.text.add(key, rename.trim());
      }
      // Said in the preview's own words for a change's texts (editorLayout.ts `changeTextWords`).
      summary.push(
        tweak.area === 'leagueName'
          ? `${changeTextWords(tweak.area, targetInfo.textColumn)} ${quoted(rename)}, which players read as ${quoted(leagueNameWords(rename.trim()))}`
          : `${changeTextWords(tweak.area, targetInfo.textColumn)} ${quoted(rename)}${isPlural ? ' (the game treats it as a plural, like the name it replaces)' : ''}`
      );
      // Keys a screen shows instead of the column (a policy branch's panel title): rewritten too.
      for (const { tag, upper } of targetInfo.screenText?.(tweak.row.existing)?.name ?? []) {
        if (upper) ctx.text.replace(tag, rename.trim().toUpperCase(), { words: rename.trim(), upper: true });
        else ctx.text.replace(tag, rename.trim());
        named(tag);
        wroteScreenText = true;
      }
    }
    // A specialist's slots are named on a building's tooltip by its name's key with _SLOTS on the end (InfoTooltipInclude.lua
    // 269-272: "Artist Slots:"), so a new name needs that text too, or the tooltip shows the bare key.
    if (tweak.area === 'specialist' && rename.trim()) ctx.text.add(txtKey(textKeyBase, '5CAM_NAME_SLOTS'), `${rename.trim()} Slots:`);
    // A resource's kind is ResourceClassType, but what decides its happiness, trade and supply is ResourceUsage (CvPlayer.cpp
    // 11024, CvPlot.cpp 5757-5764), so a change of kind writes both, as a new resource does (generate/resource.ts).
    if (tweak.area === 'resource') {
      const usage = RESOURCE_USAGE_BY_CLASS[String(changes.ResourceClassType ?? '')];
      if (usage !== undefined) sets.ResourceUsage = usage;
    }
    if (description.trim() && targetInfo.helpColumn) {
      // The game never rewrites its own text when numbers change: this is the tooltip that says what it does now.
      const paragraphs = targetInfo.paragraphs?.includes(targetInfo.helpColumn);
      if (!targetInfo.textsInPlace) sets[targetInfo.helpColumn] = ctx.text.add(txtKey(textKeyBase, '5CAM_HELP'), paragraphs ? asGameParagraphs(description) : description.trim());
      summary.push(`${changeTextWords(tweak.area, targetInfo.helpColumn)}: ${quoted(description)}`);
      for (const tag of targetInfo.screenText?.(tweak.row.existing)?.help ?? []) {
        ctx.text.replace(tag, targetInfo.textsInPlace ? asGameParagraphs(description) : description.trim());
        wroteScreenText = true;
      }
    }
    // A game city focus whose share of production changes, with no new description: its tooltip would still say the
    // game's 25% (TXT_KEY_PROCESS_WEALTH_HELP; InfoTooltipInclude.lua 389-421), so it gets one written from its share.
    // Not a World Congress project's city focus: it builds its project, and its tooltip says so.
    if (!description.trim() && tweak.area === 'process' && !isLeagueProcess(tweak.row.existing) && targetInfo.helpColumn && editsList(tweak, 'Process_ProductionYields')) {
      const view = itemView(tweak, viewsOfCtx(ctx));
      const words = processHelpText(view.rows('Process_ProductionYields'));
      sets[targetInfo.helpColumn] = ctx.text.add(txtKey(textKeyBase, '5CAM_HELP'), words);
      summary.push(`${changeTextWords(tweak.area, targetInfo.helpColumn)}, written for you because the game’s own description gives the old share: ${quoted(words)}`);
    }
    // A game resolution voted on Yea or Nay whose effects change: its proposer's pick follows its
    // effects (schema/resolutions.ts), and with no new description its tooltip is written from its numbers, as the game's
    // own states the old ones (base Help texts: "raised by 25%").
    if (tweak.area === 'resolution' && EFFECT_COLUMNS.some((col) => col in changes)) {
      const view = itemView(tweak, viewsOfCtx(ctx));
      const game = gameResolution(tweak.row.existing);
      if (game?.voter === YES_OR_NO) {
        const pick = resolutionPick((col) => view.get(col)).pick;
        if (pick !== game.proposer) {
          sets.ProposerDecision = pick;
          summary.push(`What the proposer picks: ${PICK_WORDS[pick]} (follows its effects)`);
        }
      }
      // Not World Leader or Choose Host: their tooltip says what their vote does, which their numbers do not.
      if (!description.trim() && targetInfo.helpColumn && game?.voter === YES_OR_NO) {
        const words = resolutionHelpText((col) => view.get(col), (t) => nameOf(ctx, t));
        sets[targetInfo.helpColumn] = ctx.text.add(txtKey(textKeyBase, '5CAM_HELP'), words);
        summary.push(`${changeTextWords(tweak.area, targetInfo.helpColumn)}, written for you because the game’s own description gives the old numbers: ${quoted(words)}`);
      }
    }
    // Other text the area offers (a city-state's adjective and history): a key of its own with the new words.
    for (const { column, blanks, page, before } of targetInfo.textColumns ?? []) {
      const words = textOf(tweak, column).trim();
      if (!words) continue;
      if (page) {
        // A page of its own under a fresh tag: the encyclopedia reads <tag>_HEADING_1 and <tag>_TEXT_1.
        const tag = txtKey(textKeyBase, `5CAM_${column.toUpperCase()}`);
        ctx.text.add(`${tag}_HEADING_1`, page.heading);
        ctx.text.add(`${tag}_TEXT_1`, asGameParagraphs(words));
        sets[column] = tag;
        summary.push(`${changeTextWords(tweak.area, column)}: ${quoted(words)}`);
        continue;
      }
      // A value the game fills in, typed as a blank ("[leader]"), is written as the game's own markup.
      const written = Object.entries(blanks ?? {}).reduce((w, [blank, markup]) => w.split(blank).join(markup), words);
      // A line the game appends raw to a tooltip starts on its own line (`before`).
      sets[column] = ctx.text.add(txtKey(textKeyBase, `5CAM_${column.toUpperCase()}`), (before ?? '') + written, before || blanks ? { words, before, blanks } : undefined);
      summary.push(`${changeTextWords(tweak.area, column)}: ${quoted(words)}`);
    }
    // A promotion's "needs one of these first" list is one list (src/core/schema/promotionPrereqOr.ts):
    // in words as one change, and the slots it leaves out set to NULL so the game's extra entries do not stay.
    const prereqList = tweak.area === 'promotion';
    // A pick that sets several columns together (a civilization's city look) is said once, by its choice.
    const inSets = new Set<string>();
    // Its own icons write their columns over anything else that sets them (a button picture, an older file's value).
    const iconColumns = ownIconColumns(tweak);
    for (const set of targetInfo.columnSets ?? []) {
      if (!set.columns.some((c) => c in changes)) continue;
      for (const c of set.columns) inSets.add(c);
      if (set.columns.every((c) => iconColumns.has(c))) {
        const kind = AREA_KIND[tweak.area];
        const label = (kind && fieldLabel(kind, set.field)?.label) || fieldLabel('tweak', set.field)?.label || set.field;
        markWorded(ctx, targetInfo.table, set.columns);
        summary.push(`${label} not used: its own icon is shown instead`);
        continue;
      }
      const game = baseRow(targetInfo.table, tweak.row.existing);
      const was = columnSetChoice(set, (c) => game?.[c], tweak.row.existing);
      const now = columnSetChoice(set, (c) => (c in changes ? changes[c] : game?.[c]));
      const kind = AREA_KIND[tweak.area];
      const label = (kind && fieldLabel(kind, set.field)?.label) || fieldLabel('tweak', set.field)?.label || set.field;
      markWorded(ctx, targetInfo.table, set.columns);
      // A choice by its name, without what its picker adds after a colon; values that are none of them are said as that.
      const name = (label: string | undefined) => label?.split(': ')[0];
      summary.push(`${label}: ${was ? `${name(was.label)} → ` : ''}${name(now?.label) ?? 'a mix of its own'}`);
    }
    const earlier = changesBefore(ctx.project, tweak);
    for (const [column, value] of Object.entries(changes)) {
      if (prereqList && PROMOTION_PREREQ_OR_COLUMNS.includes(column)) continue;
      if (inSets.has(column) || iconColumns.has(column)) continue;
      const { line, staysSame: same } = changeLine(ctx, targetInfo, tweak.row.existing, column, value);
      // The game's own value over what an earlier change of this mod wrote is news.
      (same && !earlier.some((c) => c.columns[column] !== undefined) ? unchanged : summary).push(line);
    }
    if (prereqList) {
      const cleared = prereqOrClears(changes, tweak.ext.noPrereqOr);
      for (const column of cleared) sets[column] = { rawSql: 'NULL' };
      if (cleared.length > 0 || PROMOTION_PREREQ_OR_COLUMNS.some((c) => c in changes)) {
        const game = rowPrereqOr(baseRow(targetInfo.table, tweak.row.existing));
        const now = effectivePrereqOr(changes, tweak.ext.noPrereqOr, undefined);
        const words = (list: string[]) => (list.length > 0 ? list.map((t) => nameOf(ctx, t)).join(' or ') : 'none');
        markWorded(ctx, targetInfo.table, PROMOTION_PREREQ_OR_COLUMNS);
        summary.push(`Needs one of these first: ${words(game)} → ${words(now)}`);
      }
    }
    // Its own pictures (art/pictures.ts: a game wonder's, a game civilization's map and Dawn of Man pictures, a game
    // leader's still scene), each written to its column as a modder would, the file converted at export.
    for (const a of areaAssets(tweak.area, 'existing')) {
      const place = a.place;
      // The column it is written to (an influence level's bar: the side the level fills).
      const column = assetColumn(a, tweak.row.existing);
      const assetId = tweak.assets[place];
      const kind = pictureKindOf(place);
      const named = kind ? CHANGE_PICTURE_FILE[kind] : undefined;
      if (!assetId || !kind || !named) continue;
      const fileName = named(file, ctx.project.properties.guid);
      ctx.imageJobs.push(pictureJob(kind, assetId, fileName, pictureFitOf(tweak.assets, place)));
      pictureFiles.push(`Art/${fileName}`);
      if (kind === 'leaderScene') {
        // A still scene of the game's own kind, imported into the game's files and named by Leaders.ArtDefineTag.
        const scene = fileName.replace(/\.dds$/, '.xml');
        sceneFiles.push({ path: `Art/${scene}`, updateDatabase: false, importIntoVFS: true, content: leaderSceneXml(fileName) });
        pictureFiles.push(`Art/${scene}`);
        sets[column] = scene;
      } else {
        sets[column] = fileName;
      }
      const fit = pictureFitOf(tweak.assets, place);
      const size = ctx.project.assets.find((a) => a.id === assetId);
      const how = size ? fitWords(size.width, size.height, kind, fit) : '';
      // A game leader's still is shown instead of its animated scene, and the voice comes with the scene.
      const instead = kind === 'leaderScene' ? ', shown instead of its animated scene, without its voice' : '';
      summary.push(`${fieldLabel('tweak', assetKey(place))?.label ?? column}: its own, ${sizeWords(kind)}${how ? `, ${how}` : ''}${instead}`);
    }
    // Its own background sound on the map (a terrain, a feature or natural wonder, an improvement): a soundscape of its
    // recordings, named by its WorldSoundscapeAudioScript.
    const soundscape = addAmbience(ctx, tweak, tweak.row.existing);
    if (soundscape) sets.WorldSoundscapeAudioScript = soundscape;
    // Its own icons (areas.ts `changeIcons`), after every column: they win over a value set for the same columns.
    const icons = changeIcons(ctx, tweak);
    Object.assign(sets, icons.sets);
    iconAfter.push(...icons.after);
    summary.push(...icons.words);
    iconFiles.push(...icons.files);
    // Columns the app works out from the boxes (an encyclopedia page's place): written with them.
    const written = areaWrites(ctx, tweak);
    Object.assign(sets, written.sets);
    summary.push(...written.words);
    if (Object.keys(sets).length > 0) {
      statements.push(`-- Change ${rowLabel} (${tweak.row.existing}) in place.`);
      if (targetInfo.keyColumns) {
        // A row named by several columns: only one the game has (the name splits into its key's values).
        if (targetInfo.types.has(tweak.row.existing)) {
          const { [targetInfo.keyColumn]: key, ...where } = rowKeyWhere(targetInfo, tweak.row.existing);
          statements.push(updateStatement(targetInfo.table, targetInfo.keyColumn, String(key), sets, where));
        }
      } else statements.push(updateStatement(targetInfo.table, targetInfo.keyColumn, tweak.row.existing, sets));
    }
    statements.push(...iconAfter);
  }

  // Child rows of the game row it changes (ItemEditBase.lists, parent = the row), after every other edit.
  if (tweak.area !== 'defines' && tweak.row.existing) {
    const allowed = new Set(targetInfo.childTables.map((t) => t.table));
    const own = { ...tweak, lists: Object.fromEntries(Object.entries(tweak.lists ?? {}).filter(([table]) => allowed.has(table))) };
    // Words a list holds (a city-state's added city names) are written as game text, a key per row, namespaced like a rename.
    // The rows it keeps are the game's after this mod's earlier changes to the same row; words those added are their keys.
    const earlier = changesBefore(ctx.project, tweak);
    // The rows of a list after every change of this mod to the row, by table: an added row a later change removes or
    // replaces is not in the end, so its words need no text row (the key still names the row this change inserts).
    const allChanges = changesTo(ctx.project, tweak.area, tweak.row.existing);
    const self = allChanges.find((c) => c.id === tweak.id);
    const endRows = new Map<string, ChildRow[]>();
    const staysAtEnd = (spec: ChildTableSpec, index: number): boolean => {
      if (!self) return true;
      if (!endRows.has(spec.table)) endRows.set(spec.table, gameRowsAfterChanges(spec, tweak.row.existing, allChanges));
      return endRows.get(spec.table)!.some((row) => addedBy(spec, [self], row)?.index === index);
    };
    const childRows = childRowsSql(
      own,
      tweak.row.existing,
      tweak.row.existing,
      (spec, column, words, index) => {
        const key = listWordsKey(textKeyBase, column, index);
        if (!staysAtEnd(spec, index)) return key;
        ctx.text.add(key, words);
        // A key the game finds by an SQL LIKE pattern (a leader's line): the collision pass checks it.
        if (spec.columns.find((c) => c.column === column)?.like) ctx.text.like.add(key);
        return key;
      },
      { project: ctx.project, prefix: ctx.prefix },
      (spec, column, row) => {
        const by = addedBy(spec, earlier, row);
        return by ? listWordsKey(tweakTextKeyBase(ctx, by.change), column, by.index) : undefined;
      }
    );
    statements.push(...childRows.statements);
    // A game speed's calendar as it ends, step by step with its years, in place of its rows one by one.
    const calendarLine = tweak.area === 'gameSpeed' && editsCalendar(own) ? calendarWords(itemCalendar(tweak, ctx.project, ctx.prefix).steps, startYearOf(ctx.project)) : undefined;
    summary.push(...childRows.details.filter((d) => !calendarLine || !isCalendarLine(d)).map((d) => d.replace(/\.$/, '')));
    if (calendarLine) summary.push(calendarLine.replace(/\.$/, ''));
    // A game unit's own selection sounds; a game leader's own background sound in diplomacy.
    if (tweak.area === 'unit') statements.push(...unitSelectionSql(ctx, tweak, tweak.row.existing));
    if (tweak.area === 'leader') addAudio(ctx, tweak, 'leaderAmbience', tweak.row.existing);
    // A road's or railroad's speed in tiles per move, with each technology that changes it.
    if (tweak.area === 'route') {
      const view = itemView(tweak, viewsOfCtx(ctx));
      const speed = view.changed('Movement') || view.editsList('Route_TechMovementChanges') ? routeSpeedWords(view) : undefined;
      if (speed) routeSpeed = speed;
    }
    // A two-way list also holds the rows other changes of this mod write for this row (they write them; this file does not).
    for (const { table } of targetInfo.childTables) {
      const spec = childTableSpec(table);
      if (!spec?.twoWay) continue;
      const from = mirroredRowsFrom(spec, ctx.project.components, tweak.row.existing, listParentOf(spec, ctx.prefix)).filter((m) => m.by !== tweak);
      if (from.length > 0) summary.push(`${spec.label}, also set by ${andList([...new Set(from.map((m) => quotedName(m.by.name)))])}: ${from.map((m) => describeMirroredRow(spec, m)).join('; ')}`);
    }
  }

  const scene = tweak.area === 'leader' && importedLeaderScene(ctx.pack, tweak.id);
  if (scene) summary.push(`uses the animated leader scene from ${scene}`);
  // Its files under Maps and media are linked in the shared media file; its recordings and what it sets of other mods are
  // written, and said, after this (generate/index.ts).
  const media = (ctx.project.pack?.files ?? []).filter((f) => f.target === tweak.id && f.purpose !== 'support' && f.name !== scene).map((f) => f.name);
  if (media.length > 0) summary.push(`uses ${andList(media)} from Maps and media`);
  const setsOtherMods = otherModFiles(ctx, tweak).length > 0;
  const saidLater = setsOtherMods || ctx.audioJobs.length > audioStart;
  const noChanges = statements.length === 0 && !scene && !wroteScreenText && media.length === 0 && !saidLater;
  if (noChanges && tweak.ext.gameplayRules?.length) return [];
  if (noChanges) {
    ctx.warnings.push({
      severity: 'warning',
      componentId: tweak.id,
      code: 'empty-change',
      message: `${messageHead(tweak.name)}this change does nothing yet. Set at least one value.`,
    });
  }

  // What is set to none where the game has none is left out, unless it is all the change sets.
  if (summary.length === 0) summary.push(...unchanged);
  const defineCount = Object.keys(changes).length;
  const target = tweak.area === 'defines' ? plural(defineCount, 'game rule', 'game rules') : tweak.row.existing ? (targetInfo.rowWords?.(tweak.row.existing, ctx.project) ?? (hasGameName(tweak.row.existing) ? theNameOf(ctx, tweak.row.existing) : `the ${targetInfo.noun} “${tweakRowName(tweak.area, tweak.row.existing)}”`)) : `${withArticle(targetInfo.noun)} not chosen yet`;
  // A game ruin reward: everything it ends up giving, its own settings and the game's together.
  const gives = tweak.area === 'goodyHut' && tweak.row.existing ? [`It gives: ${rewardGivesWords(itemView(tweak, viewsOfCtx(ctx))).join(', ') || 'nothing'}.`] : [];
  pushExplain(ctx, {
    title: `Change to the game: ${tweak.name}`,
    details: noChanges ? [
      tweak.area === 'defines' ? 'No game rules set here yet.'
        : tweak.area === 'naturalWonder' ? `No placement changes here yet. Changes to ${target} apply to newly generated maps.`
        : tweak.row.existing ? `No changes to ${target} here yet. Any changes here apply to every player.`
        : `Choose ${withArticle(targetInfo.noun)} to change for every player.`,
      // An edit made from the other end of a two-way list still belongs to that other item.
      ...summary,
    ] : [
      // Where a new map places a natural wonder is not the wonder: say what the change is about.
      tweak.area === 'naturalWonder' ? `Changes where a new map places ${target}, for maps the game makes after it.` : `Changes ${target} for every player.`,
      ...gives,
      // Scene changes are written in the shared media file.
      ...(summary.length > 0
        ? [`Changes: ${summary.join('; ')}.`, ...(routeSpeed ? [routeSpeed] : [])]
        : saidLater ? [] : ['Changes: see its file in the Files tab.']),
      tweak.area === 'defines'
        ? 'In a version of the game without these rules, the change does nothing.'
        : 'Where the player’s game does not have it (a DLC they lack), the change does nothing.',
    ],
    technical: [
      ...(statements.length > 0 ? [`File: SQL/Tweak_${file}.sql.`] : []),
      ...(media.length > 0 ? ['File: SQL/MediaAndMaps.sql links its files under Maps and media.'] : []),
      ...(scene ? [`SQL/MediaAndMaps.sql links the leader to Art/${scene}.`] : []),
      tweak.area === 'defines'
        ? `Game rules changed: ${Object.keys(changes).join(', ') || 'none yet'}.`
        : noChanges ? `Target: ${tweak.row.existing || 'not selected'} (game list: ${targetInfo.table}).`
        : `Changes the game’s own ${tweak.row.existing || 'nothing yet'} in place (game list: ${targetInfo.table}).`,
      ...(pictureFiles.length > 0 ? [`Pictures: ${pictureFiles.join(', ')}.`] : []),
      ...(iconFiles.length > 0 ? [`Icons (with their rows in XML/IconAtlases.xml): ${iconFiles.join(', ')}.`] : []),
    ],
  });

  if (statements.length === 0) return sceneFiles;
  return [
    {
      path: `SQL/Tweak_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header:
          `${FIVE_CAM_STAMP}\n` +
          (tweak.area === 'defines'
            ? `Tweak "${tweak.name}": adjust global game rules (Defines table).`
            : `Tweak "${tweak.name}": adjust the base game's ${tweak.row.existing} (${targetInfo.table} table).`),
        statements,
      }),
    },
    ...sceneFiles,
  ];
}
