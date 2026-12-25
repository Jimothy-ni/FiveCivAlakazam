/**
 * Turns a ModProject into the concrete files of a Civilization V mod.
 *
 * Browser-safe: produces text files (XML/SQL) plus *instructions* for binary
 * work (DDS icon conversion), which the Electron main process executes at
 * export time. This split lets the GUI show a live, byte-accurate preview of
 * every text file that will ship.
 *
 * Design rules:
 *  - Everything wholly new (civilizations, techs, text) is authored in XML,
 *    the most readable format for users inspecting their mod.
 *  - Everything based on an existing game object (units, buildings, eras,
 *    borrowed art) is cloned via SQL at activation time, so generated mods
 *    stay correct across game patches and DLC combinations.
 *
 * Each component kind has its own generator module; this file wires them
 * together and assembles the shared icon-atlas and text files. The shared
 * context type and the small SQL/XML helpers several generators reuse live in
 * ./shared.
 */

import { messageHead, oneEnd, quotedName } from '../format';
import { gameplayOutput } from './gameplay';
import { planPack } from '../packPlan';
import { audioFile, gameNamedSoundsFile, soundscapeBedFiles } from './audio';
import { fitWords, pictureFitOf, pictureKindOf } from '../art/pictures';
import type { LinkedEdit, ModComponent, ModProject, TweakComponent } from '../types';
import { basedOn, isNew, isTweak, textOf } from '../types';
import { ownIconColumns } from '../schema/areas';
import { layoutWords } from '../schema/editorLayout';
import { abilityIdentity, dbFragment, leaderIdentity, mintedTypes, normalizeTypePrefix, type NamedItem } from '../ids';
import { type GameDataTable, renderGameDataXml } from '../emit/xml';
import {
  FIVE_CAM_STAMP,
  newTextRegistry,
  ownValuesLine,
  plainTypes,
  pushExplain,
  quoted,
  theNameOf,
  type Ctx,
  type GeneratedMod,
  type GeneratedTextFile,
  type OwnValue,
} from './shared';
import { generateComponent } from '../registry';
import { writableExtraColumns } from '../schema/managedColumns';
import { baseRow } from '../schema/baseRows';
import { tweakTargetInfo } from '../schema/tweaks';
import { kindTable, writtenTraitColumns } from '../itemView';
import { fontText } from '../gameFont';
import { GAME_LANGUAGES, shownWords, translatedRow, translationOf, type WrittenText } from '../languages';
import { hasPluralName } from '../pluralName';
import { gameColumnsOnly } from '../otherMods';
import { otherModFiles } from './otherMods';

/**
 * The columns of its own rows a component sets, as its generator writes them, each with the row its value before
 * comes from: the row it is based on (a new item), the game's row (a change), or none when the row is written
 * fresh (a technology, a civilization), whose earlier value is not known.
 */
function ownColumnValues(c: ModComponent): OwnValue[] {
  const record = (table: string, values: Record<string, unknown> | undefined, baseType: string | null | undefined, fresh = false): OwnValue[] => {
    const base = fresh || !baseType ? undefined : baseRow(table, baseType);
    return Object.entries(values ?? {})
      .filter(([, v]) => v !== '' && v !== undefined)
      .map(([column, value]) => ({ table, column, base: fresh ? undefined : base ? (base[column] ?? null) : undefined, value, none: value === null }));
  };
  if (isTweak(c)) return c.area === 'defines' || !c.row.existing ? [] : record(tweakTargetInfo(c.area).table, gameColumnsOnly(tweakTargetInfo(c.area).table, c.columns), c.row.existing);
  if (isNew(c, 'civilization')) {
    // A unique ability's setting of 0, No or blank is not written (generate/civilization.ts), nor its free unit's
    // technology without a free unit.
    return [
      ...record('Civilizations', writableExtraColumns('Civilizations', c.columns), null, true),
      ...record('Leaders', writableExtraColumns('Leaders', c.ext.leader.columns), null, true),
      ...record('Traits', writtenTraitColumns(c.ext.ability.columns), null, true),
    ];
  }
  // A new row: based on a row of its table (`row.new`), or written fresh (a technology: `row.new` null).
  const table = kindTable(c.area);
  return table ? record(table, writableExtraColumns(table, c.columns), c.row.new, c.row.new === null) : [];
}

/**
 * "What this mod does" words every column a component sets: its generator words what it says
 * more about by hand, through the one formatter, and whatever no line of it worded is added here, from the same
 * formatter, to its "Its own values" line (or as that line, after the first). So nothing it changes goes unsaid,
 * whatever its kind.
 */
function explainOwnColumns(ctx: Ctx, c: ModComponent, explainStart: number): void {
  const entry = ctx.explain[explainStart];
  if (!entry) return;
  const missing = ownColumnValues(c).filter((v) => !ctx.worded?.has(`${v.table}.${v.column}`));
  const line = ownValuesLine(ctx, missing);
  if (!line) return;
  const words = plainTypes(ctx, line);
  const at = entry.details.findIndex((d) => d.startsWith('Its own values: '));
  if (at >= 0) entry.details[at] = `${entry.details[at]!.replace(/\.$/, '')}, ${words.slice('Its own values: '.length)}`;
  else entry.details.splice(Math.min(1, entry.details.length), 0, words);
}

/**
 * A new item with no icon of its own, based on a game row a change of this mod gives an icon (areas.ts changeIcons):
 * its row is copied after that change (order.ts), so it shows the change's icon, not the game's. Said in its preview, naming the change; the last such change wins, as in the database.
 */
function explainCopiedIcon(ctx: Ctx, c: ModComponent, explainStart: number, iconChanges: ReadonlyMap<string, TweakComponent>): void {
  if (isTweak(c)) return;
  const base = basedOn(c);
  const table = kindTable(c.area);
  if (!base || !table || c.assets.icon) return;
  const last = iconChanges.get(`${table}\u0000${base}`);
  const entry = ctx.explain[explainStart];
  if (!last || !entry) return;
  const flag = ownIconColumns(last).has('UnitFlagAtlas') ? ' and map flag' : '';
  entry.details.push(`Its icon${flag}: none imported, so it uses the new one your change ${quotedName(last.name)} gives ${theNameOf(ctx, base)}.`);
}

/**
 * "What this mod does" says which of the item's texts it writes in other languages: "Its words in other
 * languages: French (2 texts), German (1 text); the rest show in English.", counting its texts this time whose role has
 * words in the language (a translation of a role it no longer writes is not written, and validation says so).
 */
function explainTranslations(ctx: Ctx, c: ModComponent, explainStart: number): void {
  const entry = ctx.explain[explainStart];
  if (!entry || !c.translations?.length) return;
  const texts = itemTexts(ctx.text, c, ctx.prefix, [...ctx.text.entries].filter(([tag]) => ctx.text.owners.get(tag) === c.id)).filter((t) => !t.derived);
  const counts = GAME_LANGUAGES.map((l) => ({ l, n: texts.filter((t) => (translationOf(c.translations, t.key!)?.words[l.code] ?? '').trim() !== '').length })).filter((x) => x.n > 0);
  if (counts.length === 0) return;
  entry.details.push(`Its words in other languages: ${counts.map(({ l, n }) => `${l.name} (${n} ${n === 1 ? 'text' : 'texts'})`).join(', ')}; the rest show in English.`);
}

/**
 * An item's own names as its text keys hold them, each with the token it becomes in a role: its game names whole
 * (UNIT_EX_RANGER as UNIT_{ITEM}: a key made from the Type, the usual way), and the keys made from its name in another
 * way. Never its name alone: a leader called Text would take the TEXT of another key, and lose its translation with
 * the next name. Longest first.
 */
function ownNames(c: ModComponent, prefix: string): [string, string][] {
  // A change's keys are its row, its name and 5CAM (generate/tweak.ts `tweakTextKeyBase`); any other key it writes is the game's.
  if (isTweak(c)) return [[`${prefix ? `${prefix}_` : ''}${c.row.existing}_${dbFragment(c)}_5CAM`, `${c.row.existing}_{ITEM}_5CAM`]];
  // Which of its game names hold which name: a civilization's leader and ability have Types of their own.
  const holds = (token: string, kind: string) => (token === '{LEADER}' ? kind === 'leader' : token === '{ABILITY}' ? kind === 'trait' : !['leader', 'trait', 'color'].includes(kind));
  // Keys a civilization's generator makes from a name alone (generate/civilization.ts): its Civilopedia pages, city and
  // spy names, its leader's Civilopedia page.
  const heads: Record<string, readonly string[]> = isNew(c, 'civilization') ? { '{ITEM}': ['CIV5_5CAM_', 'CITY_NAME_', 'SPY_NAME_'], '{LEADER}': ['CIVILOPEDIA_LEADERS_5CAM_'] } : {};
  const out: [string, string][] = [];
  const add = (token: string, named: NamedItem) => {
    const frag = dbFragment(named, prefix);
    for (const h of heads[token] ?? []) out.push([`${h}${frag}`, `${h}${token}`]);
    for (const m of mintedTypes(c, prefix)) if (holds(token, m.kind) && m.type.endsWith(`_${frag}`)) out.push([m.type, `${m.type.slice(0, -frag.length)}${token}`]);
  };
  add('{ITEM}', c);
  if (isNew(c, 'civilization')) {
    add('{LEADER}', leaderIdentity(c));
    add('{ABILITY}', abilityIdentity(c));
  }
  return out.sort((a, b) => b[0].length - a[0].length);
}

/** Where `word` first stands in `key` as whole words between underscores, or -1. */
export function wordAt(key: string, word: string): number {
  for (let at = key.indexOf(word); at >= 0; at = key.indexOf(word, at + 1)) {
    const end = at + word.length;
    if ((at === 0 || key[at - 1] === '_') && (end === key.length || key[end] === '_')) return at;
  }
  return -1;
}

/**
 * A text's role: its key with the item's own names in it (its name's, its leader's, its ability's; each its first
 * whole run of words between underscores) as {ITEM}, {LEADER}, {ABILITY}. `names` is
 * in order of preference: once a name's token is placed, its other forms are passed over, so a unit called Help keeps
 * the role of its help text (TXT_KEY_UNIT_EX_HELP_HELP is TXT_KEY_UNIT_{ITEM}_HELP, never …_{ITEM}_{ITEM}) and one
 * called Unit keeps the key's own UNIT. A rename or a new prefix moves every key of the item but no role,
 * so a translation found by its role stays with its text.
 */
export function roleKey(tag: string, names: readonly [string, string][]): string {
  const head = tag.startsWith('TXT_KEY_') ? 'TXT_KEY_' : '';
  let rest = tag.slice(head.length);
  const placed = new Set<string>();
  for (const [frag, replacement] of names) {
    const token = /\{[A-Z]+\}/.exec(replacement)?.[0] ?? replacement;
    if (!frag || placed.has(token)) continue;
    const at = wordAt(rest, frag);
    if (at < 0) continue;
    rest = rest.slice(0, at) + replacement + rest.slice(at + frag.length);
    placed.add(token);
  }
  return head + rest;
}

/**
 * The texts an item writes, in the order written, each with its role (two keys of one role keep their own keys as
 * roles), its shape, and whether it is written from another of its texts (capitals of its name: not translated on
 * its own). `written`: its texts, in that order.
 */
function itemTexts(text: Ctx['text'], c: ModComponent, prefix: string, written: readonly (readonly [tag: string, english: string])[]): WrittenText[] {
  const names = ownNames(c, prefix);
  const seen = new Set<string>();
  const out: WrittenText[] = [];
  for (const [tag, english] of written) {
    let key = roleKey(tag, names);
    if (seen.has(key)) key = tag;
    seen.add(key);
    const shape = text.shapes.get(tag);
    out.push({ tag, text: english, owner: c.id, key, ...(shape ? { shape } : {}) });
  }
  for (const t of out) {
    if (!t.shape?.upper) continue;
    const base = out.find((o) => o !== t && !o.shape?.upper && shownWords(o.text, o.shape) === t.shape!.words);
    if (base) {
      t.derived = true;
      t.key = base.key;
    }
  }
  return out;
}

/** The last change of the project giving each game row an icon of its own, by `<table>\0<row>` (one pass). */
function iconChangesByRow(components: readonly ModComponent[]): Map<string, TweakComponent> {
  const out = new Map<string, TweakComponent>();
  for (const t of components) {
    if (!isTweak(t) || t.area === 'defines' || !t.row.existing || !t.assets.icon) continue;
    if (ownIconColumns(t).has('IconAtlas')) out.set(`${tweakTargetInfo(t.area).table}\u0000${t.row.existing}`, t);
  }
  return out;
}

/** "What this mod does" says a name is written as a plural, in its box's words. */
function explainPluralName(ctx: Ctx, c: ModComponent, explainStart: number): void {
  if (!hasPluralName(c)) return;
  const name = c.name.trim();
  ctx.explain[explainStart]?.details.push(`${layoutWords(c.area, 'new').plural?.label}: the game writes ${quoted(`${name} have`)}, not ${quoted(`${name} has`)}.`);
}

/**
 * "What this mod does" names every text and picture a new item has of its own, by the words of its
 * box in the editor (editorLayout.ts `layoutWords`): "Its words: Help text “…”; Civilopedia text “…”." and "Its
 * pictures: Icon.". A civilization's leader's name and its ability's name and description are its words too, and its
 * leader's portrait one of its pictures. A text of only spaces is written as it is (the generator writes it), so it is
 * said; a picture is claimed only when the project has its image. A change says its new words in its own line
 * (generate/tweak.ts).
 */
function explainOwnWords(ctx: Ctx, c: ModComponent, explainStart: number): void {
  const entry = ctx.explain[explainStart];
  if (!entry || isTweak(c)) return;
  const words = layoutWords(c.area, 'new');
  const said: string[] = [];
  for (const [column, box] of words.texts) {
    const w = textOf(c, column);
    if (w !== '') said.push(`${box.label} ${quoted(w)}`);
  }
  const ext = c.ext as { leader?: LinkedEdit; ability?: LinkedEdit };
  for (const l of words.linked) {
    const edit = ext[l.of];
    const w = l.part === 'name' ? (edit?.name ?? '') : (edit?.texts[l.part.text] ?? '');
    if (w !== '') said.push(`${l.label} ${quoted(w)}`);
  }
  const has = (id: string | undefined) => !!id && ctx.project.assets.some((a) => a.id === id);
  // A picture of another shape says how it is made to fit ("cropped to fill: … keeping the middle").
  const withFit = (label: string, record: Record<string, string>, place: string) => {
    const kind = pictureKindOf(place);
    const asset = ctx.project.assets.find((a) => a.id === record[place]);
    const how = kind && asset ? fitWords(asset.width, asset.height, kind, pictureFitOf(record, place)) : '';
    return how ? `${label} (${how})` : label;
  };
  const pictures = [
    ...[...words.images].filter(([place]) => has(c.assets[place])).map(([place, box]) => withFit(box.label, c.assets, place)),
    ...words.linkedImages.filter((i) => has(ext[i.of]?.assets[i.place])).map((i) => withFit(i.label, ext[i.of]!.assets, i.place)),
  ];
  if (said.length > 0) entry.details.push(`Its words: ${said.join('; ')}.`);
  if (pictures.length > 0) entry.details.push(`Its pictures: ${pictures.join(', ')}.`);
}

/** The file of the mod's words in the game's other languages (beside XML/GameText.xml, so a problem in one leaves the English). */
export const TRANSLATIONS_FILE = 'XML/GameTextTranslations.xml';

/**
 * The rows of each other language's table (languages.ts): every text the mod writes, in every language, its
 * translation where its item has one for the text's role (shaped as its English, with its gender, article and
 * plurality), else its English, marked plural where the English name is. The player's own language then always has the mod's row, which the game shows first:
 * no other language's row (an English install holds German, Spanish, French, Italian and Chinese rows of the
 * expansions) can win the lookup, and an install whose languages leave English out still reads the mod. A game text a
 * change rewrites (`replaced`) is first deleted in every language, as in English.
 */
function translationTables(project: ModProject, text: Ctx['text'], written: readonly WrittenText[]): GameDataTable[] {
  const byId = new Map(project.components.map((c) => [c.id, c]));
  const byTag = new Map(written.map((w) => [w.tag, w]));
  const deletes = [...text.replaced].map((tag) => ({ Tag: tag }));
  return GAME_LANGUAGES.map((l) => ({
    name: l.table,
    deletes,
    rows: [...text.entries].map(([tag, english]) => {
      const w = byTag.get(tag);
      const item = w?.owner ? byId.get(w.owner) : undefined;
      const t = w?.key ? translationOf(item?.translations, w.key) : undefined;
      const row = t ? translatedRow(t, l.code, w?.shape, text.names.get(tag)) : undefined;
      return { Tag: tag, Text: fontText(row?.Text ?? english, l.code), Gender: row?.Gender ?? null, Plurality: row ? row.Plurality : text.plural.has(tag) ? '2' : null };
    }),
  }));
}

export type { ExplainEntry, GeneratedMod } from './shared';

import { orderForGeneration } from './order';

export function generateMod(project: ModProject): GeneratedMod {
  const pack = project.pack && planPack(project);
  const ctx: Ctx = {
    project,
    pack,
    prefix: normalizeTypePrefix(project.properties.typePrefix),
    text: newTextRegistry(),
    atlasTables: { name: 'IconTextureAtlases', rows: [] },
    iconJobs: [],
    imageJobs: [],
    audioJobs: [],
    keptSoundscapes: [],
    warnings: [],
    explain: [],
  };

  // XML database updates must run before the SQL ones that reference their rows,
  // so partition every component's generated files by format and keep all XML
  // ahead of all SQL. Each kind's generator is dispatched through the registry.
  const xmlFiles: GeneratedTextFile[] = [];
  const sqlFiles: GeneratedTextFile[] = [];

  const iconChanges = iconChangesByRow(project.components);
  // Items whose generator stopped: their texts are not all known, so their translations are not judged (translationTexts.ts).
  const unwritten: string[] = [];
  for (const component of orderForGeneration(project.components, ctx.prefix)) {
    // Tag every file and explanation this component produces with its id, so the
    // preview can group output by component (shared files added below stay
    // untagged). Generators push one explain entry per component during the call.
    // Art jobs and text keys are tagged too, so validation can name the two
    // components behind any colliding art file, atlas or text key.
    const explainStart = ctx.explain.length;
    const iconStart = ctx.iconJobs.length;
    const imageStart = ctx.imageJobs.length;
    const audioStart = ctx.audioJobs.length;
    ctx.text.owner = component.id;
    ctx.worded = new Set();
    // Safe before validation (the live analysis generates first): an item its generator cannot write (a value of
    // the wrong type in memory) writes nothing and says so as an error, instead of stopping the whole mod.
    let files: ReturnType<typeof generateComponent>;
    try {
      files = generateComponent(ctx, component);
      // What it sets of another mod's columns and tables: a file of its own after its own (generate/otherMods.ts).
      files = [...files, ...otherModFiles(ctx, component, explainStart)];
    } catch (e) {
      unwritten.push(component.id);
      ctx.warnings.push({ severity: 'error', componentId: component.id, message: `${messageHead(component.name)}something in it could not be written, so export is off until it is fixed. Look for a box with words where a number belongs.` });
      pushExplain(ctx, { title: component.name, details: ['Not written until its problem is fixed.'], technical: [`The error: ${e instanceof Error ? e.message : String(e)}`] });
      files = [];
    }
    for (const file of files) {
      file.componentId = component.id;
      (file.path.endsWith('.xml') ? xmlFiles : sqlFiles).push(file);
    }
    explainOwnColumns(ctx, component, explainStart);
    explainPluralName(ctx, component, explainStart);
    explainOwnWords(ctx, component, explainStart);
    const entry = ctx.explain[explainStart];
    if (entry) for (const job of ctx.audioJobs.slice(audioStart)) {
      const asset = project.assets.find((a) => a.id === job.assetId);
      if (asset) entry.details.push(`${job.label}: ${asset.originalName}.`);
      (entry.technical ??= []).push(`${job.path} — ${job.script} (${job.soundType})`);
    }
    explainCopiedIcon(ctx, component, explainStart, iconChanges);
    explainTranslations(ctx, component, explainStart);
    for (let i = explainStart; i < ctx.explain.length; i++) {
      ctx.explain[i]!.componentId = component.id;
    }
    for (let i = iconStart; i < ctx.iconJobs.length; i++) ctx.iconJobs[i]!.componentId = component.id;
    for (let i = imageStart; i < ctx.imageJobs.length; i++) ctx.imageJobs[i]!.componentId = component.id;
  }
  ctx.text.owner = undefined;
  ctx.worded = undefined;

  if (ctx.audioJobs.some((j) => !j.shared)) xmlFiles.unshift(audioFile(ctx.audioJobs, ctx.keptSoundscapes));
  // A sound under a name the game owns, apart and replaceable (generate/audio.ts gameNamedSoundsFile).
  sqlFiles.unshift(...gameNamedSoundsFile(ctx.audioJobs));
  // A soundscape's bed as the program reads it, in two files of their own after the rows (generate/audio.ts).
  sqlFiles.unshift(...soundscapeBedFiles(ctx.audioJobs, ctx.keptSoundscapes));
  if (ctx.atlasTables.rows.length > 0) {
    xmlFiles.push({
      path: 'XML/IconAtlases.xml',
      updateDatabase: true,
      content: renderGameDataXml([ctx.atlasTables], `${FIVE_CAM_STAMP}\nIcon atlas registrations for all imported art.`),
    });
  }

  // Every text with its item and role (languages.ts WrittenText): the translations' rows, the Other languages list, the checks.
  const roles = new Map<string, WrittenText>();
  const textsByOwner = new Map<string, [string, string][]>();
  for (const entry of ctx.text.entries) {
    const owner = ctx.text.owners.get(entry[0]);
    if (owner !== undefined) (textsByOwner.get(owner) ?? textsByOwner.set(owner, []).get(owner)!).push(entry);
  }
  for (const c of project.components) for (const w of itemTexts(ctx.text, c, ctx.prefix, textsByOwner.get(c.id) ?? [])) roles.set(w.tag, w);
  const writtenTexts: WrittenText[] = [...ctx.text.entries].map(([tag, text]) => roles.get(tag) ?? { tag, text, owner: ctx.text.owners.get(tag) });
  if (ctx.text.entries.size > 0) {
    const textTable: GameDataTable = {
      name: 'Language_en_US',
      rows: [...ctx.text.entries].map(([tag, text]) => ({ Tag: tag, Text: fontText(text, 'en_US'), Plurality: ctx.text.plural.has(tag) ? '2' : null })),
      // The game's own texts a change rewrites: deleted first, so their new row does not clash with the game's.
      deletes: [...ctx.text.replaced].map((tag) => ({ Tag: tag })),
    };
    xmlFiles.push({
      path: 'XML/GameText.xml',
      updateDatabase: true,
      content: renderGameDataXml([textTable], `${FIVE_CAM_STAMP}\nAll in-game text added by this mod.`),
    });
    const translated = translationTables(project, ctx.text, writtenTexts);
    {
      xmlFiles.push({
        path: TRANSLATIONS_FILE,
        updateDatabase: true,
        content: renderGameDataXml(
          translated,
          `${FIVE_CAM_STAMP}\nThis mod's text in the game's other languages: its translations, else its English, so the player's own language always has the mod's row.`
        ),
      });
    }
  }

  const gameplay = gameplayOutput(project);
  // Database update order: XML first (new civ/tech rows and text), then SQL
  // (clones and overrides that reference those rows).
  // The pack contributes only map and media registrations. Earlier table edits
  // are retained in the save for conversion and never become a second SQL writer.
  return {
    ...(pack ? {pack} : {}),
    files: [...xmlFiles, ...sqlFiles, ...(pack?.text ?? []), ...gameplay.files],
    iconJobs: ctx.iconJobs,
    imageJobs: ctx.imageJobs,
    audioJobs: ctx.audioJobs,
    warnings: ctx.warnings,
    explain: [...ctx.explain, ...gameplay.explain].map((e) => ({ ...e, details: e.details.map(oneEnd) })),
    textConflicts: ctx.text.conflicts,
    writtenTexts,
    unwritten,
    newTextKeys: [...ctx.text.entries.keys()].filter((tag) => !ctx.text.replaced.has(tag)).map((tag) => ({ tag, owner: ctx.text.owners.get(tag) })),
    likeKeys: [...ctx.text.like].map((tag) => ({ tag, owner: ctx.text.owners.get(tag) })),
  };
}
