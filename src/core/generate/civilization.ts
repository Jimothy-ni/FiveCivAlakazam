/**
 * Civilization generator.
 *
 * Everything wholly new (the civ, its leader and unique ability, colors, city
 * names, start bias) is authored in XML, the most readable format for users
 * inspecting their mod; a companion SQL file borrows the visual identity (3D
 * city/unit art, leader scene, map image) of an existing civ + leader so the
 * mod needs no custom 3D assets and stays correct across patches/DLC.
 */

import { addAudio, leaderThemeSql } from './audio';
import { empireName, inSentence, plural, messageHead, withoutArticle, possessive } from '../format';
import { hasPluralName } from '../pluralName';
import type { CivilizationComponent } from '../types';
import { DB_CIVILIZATIONS } from '../schema/civ5db.generated';
import { atlasName, componentTypeName, dbFragment, leaderIdentity, leaderTypeName, ownFileName, playerColorNames, toFileFragment, traitTypeName, txtKey } from '../ids';
import type { GameDataTable } from '../emit/xml';
import { borrow, borrowOr, renderSqlScript, updateStatement } from '../emit/sql';
import type { SqlValue } from '../emit/ops';
import { projectTypes } from './projectRefs';
import { addIconAtlas, addItemName, classValueWords, FIVE_CAM_STAMP, labelledValue, markWorded, nameOf, pushExplain, viewsOfCtx, type Ctx, type GeneratedTextFile, pictureJob, writesToWords } from './shared';
import { writableExtraColumns } from '../schema/managedColumns';
import { wholeHundredsNote } from '../wholeHundreds';
import { explainChildRows, freshChildRows, itemWordsWriter } from './childRows';
import { childTableSpec, describeChildRow, rowsAfterList } from '../schema/childTables';
import { civNames, civReligion, civStartBias, leaderWeights, nameKeyNumbers, STAND_IN_SPY_NAME, type NameList } from '../schema/civilizationLists';
import { TABLE_FIELDS } from '../schema/tableFields';
import { ATLAS_SIZES, CITY_LOOK_COLUMNS, CITY_LOOK_OPTIONS, cityLookOf, PERSONALITY_FIELDS } from '../schema/civ5data';
import { columnLabel } from '../schema/tableFields';
import { fieldLabel } from '../schema/fieldLabels';
import { leaderValue } from '../factory';
import { leaderSceneXml, pictureFitOf, sizeWords } from '../art/pictures';
import { classAsWritten, ownNamesIn, writtenTraitColumns } from '../itemView';
import { importedLeaderScene } from '../packPlan';
import { textOf } from '../types';

/** Leader flavour written for a flavour the user left unset (the 0–10 scale's middle; the list's starting rows). */
const NEUTRAL_FLAVOR = 5;

/** The lists this generator writes itself, as format 7 wrote them (keys by place, presence rows, every goal at 5). */
const WRITTEN_ABOVE: ReadonlySet<string> = new Set([
  'Civilization_CityNames',
  'Civilization_SpyNames',
  'Civilization_Start_Along_Ocean',
  'Civilization_Start_Along_River',
  'Civilization_Start_Region_Priority',
  'Civilization_Start_Region_Avoid',
  'Civilization_Religions',
  'Leader_Flavors',
  'Leader_MajorCivApproachBiases',
  'Leader_MinorCivApproachBiases',
]);

function colorTo01(v: number): number {
  return Math.round((Math.max(0, Math.min(255, v)) / 255) * 1000) / 1000;
}

// What a new civilization looks like and copies its look from (DEFAULT_LOOKS_LIKE, borrowedLook) is in ./order, which
// writes it before any change of this mod to those rows, and which the encyclopedia page's place reads without the generators.
import { borrowedLook, DEFAULT_LOOKS_LIKE } from './order';
import { leaderTheme, leaderThemeWords, musicWords, ownMusicMoods, ownThemeMoods, soundtrackOf } from '../civilizationMusic';

/**
 * "How the AI plays: Offence 10, Boldness 10, War 9, the rest normal.": every
 * goal, personality box and attitude set away from where the editor starts it
 * (a goal or attitude at 5, a personality box at the new leader's value),
 * by the labels the civilization editor shows.
 */
function aiPlayWords(civ: CivilizationComponent): string {
  const parts: string[] = [];
  // (Its leader's goals and attitudes are lists since format 8, worded as its other lists are.)
  for (const f of PERSONALITY_FIELDS) {
    const v = leaderValue(civ, f.column);
    if (v !== f.start) parts.push(`${f.label} ${v}`);
  }
  const lists = ['Leader_Flavors', 'Leader_MajorCivApproachBiases', 'Leader_MinorCivApproachBiases'] as const;
  const set = lists.some((t) => Object.values(leaderWeights(civ, t)).some((v) => v !== NEUTRAL_FLAVOR));
  return parts.length > 0 ? `How a computer player plays it: ${parts.join(', ')}, the rest normal.` : set ? 'How a computer player plays it: a normal personality.' : 'How a computer player plays it: normal in every way.';
}

/** Its ability's settings said on lines of their own: its free building, its free unit and that unit's technology. */
const OWN_LINE_TRAIT_COLUMNS: ReadonlySet<string> = new Set(['FreeBuilding', 'FreeUnit', 'FreeUnitPrereqTech']);

/** Its ability's settings written in the companion SQL: its free unit (it may name a unit class this mod makes in SQL) and that unit's technology. */
const SQL_TRAIT_COLUMNS: ReadonlySet<string> = new Set(['FreeUnit', 'FreeUnitPrereqTech']);

/** The Yes/No columns of the unique ability (TABLE_FIELDS.Traits). */
const TRAIT_FLAGS = new Set((TABLE_FIELDS.Traits?.groups ?? []).flatMap((g) => (g.flags ?? []).map((f) => f.column)));


/** What it starts the game with, in words, as its starting kit ends (childTables/civilizations.ts startsWith). */
function startingKitWords(ctx: Ctx, civ: CivilizationComponent): string {
  const parts = ['Civilization_FreeUnits', 'Civilization_FreeBuildingClasses', 'Civilization_FreeTechs'].flatMap((table) => {
    const spec = childTableSpec(table);
    return spec ? rowsAfterList(spec, undefined, civ.lists?.[table] ?? {}, { component: civ }).map((r) => describeChildRow(spec, r, ownNamesIn(viewsOfCtx(ctx)))) : [];
  });
  return parts.length > 0 ? `It starts with: ${parts.join('; ')}.` : 'It starts with nothing.';
}


/** The Dawn of Man speech of a civilization that has none of its own. */
const blankDawnOfMan = (civ: CivilizationComponent) => `${civ.ext.leader.name}, the people of ${inSentence(civ.name)} look to you to guide them to glory.`;

export function generateCivilization(ctx: Ctx, civ: CivilizationComponent): { tables: GameDataTable[]; sqlFiles: GeneratedTextFile[] } {
  // Stable database fragment for the civ (its frozen dbName, else from the name);
  // every CIVILIZATION_*/COLOR_PLAYER_*/civilopedia identifier rides on it, so
  // renaming the display label never moves the civ's database identity. The
  // leader and trait keep their own name-derived identities (separate fields).
  const frag = dbFragment(civ, ctx.prefix);
  const file = toFileFragment(civ);
  const ownFile = (name: string) => ownFileName(ctx.project.properties.guid, name);
  const civType = componentTypeName('civilization', civ, ctx.prefix);
  // Leader and trait are their own database identities (see ids.ts).
  const leaderType = leaderTypeName(civ, ctx.prefix);
  const narration = addAudio(ctx, civ, 'narration', civType);
  addAudio(ctx, civ, 'peaceMusic', leaderType);
  addAudio(ctx, civ, 'warMusic', leaderType);
  // Its leader's background sound in diplomacy, by the name the program builds from the leader's Type.
  addAudio(ctx, civ, 'leaderAmbience', leaderType);
  const traitType = traitTypeName(civ, ctx.prefix);
  const t = ctx.text;

  // As in every base civ: Description is the long name ("American Empire") and
  // ShortDescription the short one ("America"). Its name is the short one; its
  // own Description words (its full name) the long "<name> Empire" form.
  const descKey = t.add(txtKey(civType, 'DESC'), textOf(civ, 'Description') || empireName(civ.name));
  const shortKey = addItemName(ctx, civ, txtKey(civType, 'SHORT_DESC'));
  // "Candy Empire" is one empire; only a full name that is the plural name itself is a plural.
  if (hasPluralName(civ) && textOf(civ, 'Description').trim() === civ.name.trim()) t.plural.add(descKey);
  const adjKey = t.add(txtKey(civType, 'ADJECTIVE'), textOf(civ, 'Adjective') || withoutArticle(civ.name));
  // The Civilopedia reads <tag>_HEADING_n/_TEXT_n; the 5CAM marker keeps the tag
  // from ever equalling a base civ's (TXT_KEY_CIV5_MONGOLIA), whose text it would replace.
  const pediaTag = `TXT_KEY_CIV5_5CAM_${frag}`;
  t.add(`${pediaTag}_HEADING_1`, 'History');
  t.add(`${pediaTag}_TEXT_1`, textOf(civ, 'Civilopedia') || `${civ.name} awaits its history.`);
  const domKey = t.add(txtKey(civType, 'DOM'), textOf(civ, 'DawnOfManQuote') || blankDawnOfMan(civ));
  const leaderKey = t.add(txtKey(leaderType), civ.ext.leader.name);
  t.names.set(leaderKey, 'leader').set(descKey, 'fullName');
  // Its own article, else the civilization's.
  const leaderArticle = textOf(civ.ext.leader, 'Civilopedia') || textOf(civ, 'Civilopedia') || `${civ.ext.leader.name}, leader of ${civ.name}.`;
  // The leader's Civilopedia article is reached through Leaders.CivilopediaTag
  // and its paged keys, as on every base leader (TXT_KEY_CIVILOPEDIA_LEADERS_…).
  // The 5CAM marker keeps it from equalling a base leader's tag (…_LEADERS_GENGHIS).
  const leaderPediaTag = `TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_${leaderType.replace(/^LEADER_/, '')}`;
  t.add(`${leaderPediaTag}_NAME`, civ.ext.leader.name);
  t.add(`${leaderPediaTag}_SUBTITLE`, `Leader of ${civ.name}`);
  // Written even when blank: the page always shows this line, and a missing key shows its own name (CivilopediaScreen.lua 4030-4031).
  t.add(`${leaderPediaTag}_LIVED`, textOf(civ.ext.leader, 'Lived'));
  t.add(`${leaderPediaTag}_HEADING_1`, 'History');
  // Leaders.Civilopedia names the article too: the game's own leaders name a key there that has no text, and no screen reads it.
  const leaderPediaKey = t.add(`${leaderPediaTag}_TEXT_1`, leaderArticle);
  const traitKey = t.add(txtKey(traitType), textOf(civ.ext.ability, 'Description') || `The unique ability of ${civ.name}.`);
  const traitShortKey = t.add(txtKey(traitType, 'SHORT'), civ.ext.ability.name || `${civ.name}'s Ability`);

  const civAtlas = atlasName(civType);
  const civAlphaAtlas = atlasName(civType, 'ALPHA');
  const leaderAtlas = atlasName(leaderType);

  addIconAtlas(ctx, {
    atlas: civAtlas,
    sizes: ATLAS_SIZES.standard,
    name: `Civ${file}`,
    source: civ.assets.icon ? { kind: 'asset', assetId: civ.assets.icon } : { kind: 'placeholder' },
  });
  addIconAtlas(ctx, {
    atlas: civAlphaAtlas,
    sizes: ATLAS_SIZES.alpha,
    name: `Civ${file}__Alpha`,
    source: civ.assets.alphaIcon
      ? { kind: 'asset', assetId: civ.assets.alphaIcon }
      : civ.assets.icon
        ? { kind: 'deriveWhite', assetId: civ.assets.icon }
        : { kind: 'placeholder', white: true },
    // The build's white-symbol warnings go to the picker the symbol is made from.
    ...(civ.assets.alphaIcon ? {} : { field: 'assets.icon' }),
  });
  addIconAtlas(ctx, {
    atlas: leaderAtlas,
    sizes: ATLAS_SIZES.standard,
    name: `Leader${toFileFragment(leaderIdentity(civ))}`,
    source: civ.ext.leader.assets.icon ? { kind: 'asset', assetId: civ.ext.leader.assets.icon } : { kind: 'placeholder' },
  });

  let domImage: string | null = null;
  if (civ.assets.dawnOfMan) {
    // `DOM_Civ<file>`: base images are DOM_<leader>.dds (DOM_Washington.dds), so
    // the "Civ" marker keeps a civ named after a base leader from replacing one.
    domImage = `${ownFile(`DOM_Civ${file}`)}.dds`;
    ctx.imageJobs.push(pictureJob('dawnOfMan', civ.assets.dawnOfMan, domImage, pictureFitOf(civ.assets, 'dawnOfMan')));
  }
  // Its own map picture (Civilizations.MapImage, 360x412 with the game's frame; art/pictures.ts). `Map_Civ<file>`:
  // base files are Map<Name>512.dds and Map<Name>360x410.dds, so the underscore keeps them apart.
  let mapImage: string | null = null;
  if (civ.assets.map) {
    mapImage = `${ownFile(`Map_Civ${file}`)}.dds`;
    ctx.imageJobs.push(pictureJob('map', civ.assets.map, mapImage, pictureFitOf(civ.assets, 'map')));
  }
  // Its leader's own still picture: a scene file of the game's still kind, the whole of which is
  // `<LeaderScene FallbackImage="…"/>` as Firaxis ships its steampunk scenario's leaders
  // (Assets/DLC/Expansion/Scenarios/SteampunkScenario/Curnow_Scenario_Scene.xml), imported into the game's files and
  // named by Leaders.ArtDefineTag (that scenario's NewCivilizations.xml 185-221). The picture is 1600x900, as 34 of the
  // game's 35 scene pictures are. It wins over a borrowed scene ("Use a different leader scene").
  const animatedScene = importedLeaderScene(ctx.pack, civ.id);
  let leaderScene = animatedScene ?? null;
  const leaderPicture = civ.ext.leader.assets.scene;
  const sceneFiles: GeneratedTextFile[] = [];
  if (leaderPicture) {
    const scene = ownFile(`LeaderScene_Civ${file}`);
    leaderScene = `${scene}.xml`;
    const still = `${scene}.dds`;
    ctx.imageJobs.push(pictureJob('leaderScene', leaderPicture, still, pictureFitOf(civ.ext.leader.assets, 'scene')));
    sceneFiles.push({ path: `Art/${leaderScene}`, updateDatabase: false, importIntoVFS: true, content: leaderSceneXml(still) });
  }

  // Generation-time warnings for project-data pitfalls, so the audit file
  // has them (FiveCivAlakazam.audit.json, by way of ctx.warnings).
  const start = civStartBias(civ);
  if (start.ocean && start.river) {
    ctx.warnings.push({
      severity: 'warning',
      componentId: civ.id,
      field: 'startBias',
      message: `${messageHead(civ.name)}it asks to start both on the coast and by a river, but the game honours only one start bias. Choose one under Start bias on the Starting place tab.`,
    });
  }
  if (!civ.ext.leader.assets.icon) {
    ctx.warnings.push({
      severity: 'warning',
      componentId: civ.id,
      field: 'ext.leader.assets.icon',
      todo: true,
      message: `${messageHead(civ.name)}no leader portrait imported, so ${civ.ext.leader.name} shows a plain stand-in picture. Import a leader portrait before you share the mod.`,
    });
  }
  // An older project still on the old factory default (Greece and Alexander),
  // with no art of its own, most likely never chose what it looks like. (A new
  // one leaves "Looks like" empty, which validation reports.)
  if (civ.ext.borrowArtFromCiv === 'CIVILIZATION_GREECE' && civ.ext.borrowSceneFromLeader === 'LEADER_ALEXANDER' && !civ.assets.icon && !civ.ext.leader.assets.icon && !leaderScene && !mapImage) {
    ctx.warnings.push({
      severity: 'warning',
      componentId: civ.id,
      field: 'ext.borrowArtFromCiv',
      message: `${messageHead(civ.name)}it looks like Greece, which older versions of 5CAM chose for you. It has Greek cities, the Greek map and Dawn of Man pictures, and Alexander’s diplomacy scene. If you did not mean that, choose what it looks like on Basics.`,
    });
  }

  // Named as the game names its own: the emblem's colour, and the background's (its main colour).
  const { icon: iconColorType, background: backgroundColorType } = playerColorNames(frag);
  const playerColorType = componentTypeName('playerColor', civ, ctx.prefix);

  const tables: GameDataTable[] = [];

  // Its own city look (its ArtStyle columns, one pick: a column set), if it has one.
  const ownStyle = (col: string): string | undefined => {
    const v = civ.columns[col];
    return typeof v === 'string' && v ? v : undefined;
  };
  tables.push({
    name: 'Civilizations',
    // "America" in the rows below would read as if the mod looked like it.
    comment: mapImage
      ? `ArtDefineTag is a placeholder. SQL/Civ_${file}_Art.sql replaces it with this mod's own choice of look.`
      : `ArtDefineTag and MapImage are placeholders. SQL/Civ_${file}_Art.sql replaces them with this mod's own choice of look.`,
    rows: [
      {
        Type: civType,
        Description: descKey,
        ShortDescription: shortKey,
        Adjective: adjKey,
        CivilopediaTag: pediaTag,
        DefaultPlayerColor: playerColorType,
        // Art identity is borrowed from an existing civilization by the
        // companion SQL file; these placeholders are immediately replaced.
        ArtDefineTag: 'ART_DEF_CIVILIZATION_AMERICA',
        // Its own city look; one that follows "Looks like" is written by that file alone.
        ...Object.fromEntries(CITY_LOOK_COLUMNS.flatMap((col) => (ownStyle(col) ? [[col, ownStyle(col)!]] : []))),
        PortraitIndex: 0,
        IconAtlas: civAtlas,
        AlphaIconAtlas: civAlphaAtlas,
        MapImage: mapImage ?? 'MapAmerica512.dds',
        DawnOfManQuote: domKey,
        DawnOfManAudio: narration,
        ...(domImage ? { DawnOfManImage: domImage } : {}),
      },
    ],
  });

  tables.push({
    name: 'Colors',
    rows: [
      { Type: backgroundColorType, Red: colorTo01(civ.ext.primaryColor.r), Green: colorTo01(civ.ext.primaryColor.g), Blue: colorTo01(civ.ext.primaryColor.b), Alpha: 1 },
      { Type: iconColorType, Red: colorTo01(civ.ext.secondaryColor.r), Green: colorTo01(civ.ext.secondaryColor.g), Blue: colorTo01(civ.ext.secondaryColor.b), Alpha: 1 },
    ],
  });
  tables.push({
    name: 'PlayerColors',
    rows: [
      // The game draws the emblem in PrimaryColor, and flags and borders in SecondaryColor.
      { Type: playerColorType, PrimaryColor: iconColorType, SecondaryColor: backgroundColorType, TextColor: 'COLOR_PLAYER_WHITE_TEXT' },
    ],
  });

  // Its city and spy names are lists (format 8), written here with the keys format 7 gave them: the n-th name takes
  // TXT_KEY_CITY_NAME_<civ>_<n>, n the name's own number (ChildRowsEdit.keyNumbers; 0, 1, … in order when none is stored).
  const names = (table: NameList, column: string, keyOf: (n: number) => string) => {
    const words = civNames(civ, table);
    const numbers = nameKeyNumbers(words, civ.lists?.[table]);
    return { words, rows: words.map((name, i) => ({ CivilizationType: civType, [column]: t.add(keyOf(numbers[i]!), name.trim()) })) };
  };
  const cityNames = names('Civilization_CityNames', 'CityName', (n) => `TXT_KEY_CITY_NAME_${frag}_${n}`);
  for (const row of cityNames.rows) t.names.set(String(row.CityName), 'city');
  tables.push({ name: 'Civilization_CityNames', rows: cityNames.rows });
  const spyNames = names('Civilization_SpyNames', 'SpyName', (n) => `TXT_KEY_SPY_NAME_${frag}_${n}`);
  // With no spy name at all the game asks for name -1 at the first spy, a place before its list (CvEspionageClasses.cpp
  // 942-957, CvInfos.cpp 2236), and will probably crash: so one plain name stands in until the author writes theirs.
  const spyRows = spyNames.rows.length > 0 ? spyNames.rows : [{ CivilizationType: civType, SpyName: t.add(`TXT_KEY_SPY_NAME_${frag}_DEFAULT`, STAND_IN_SPY_NAME) }];
  tables.push({ name: 'Civilization_SpyNames', rows: spyRows });

  // Its starting kit (Civilization_FreeBuildingClasses, _FreeTechs, _FreeUnits) is written with its other lists below:
  // a Palace, Agriculture and one Settler unless the editor changes them (childTables/civilizations.ts startsWith).
  tables.push({
    name: 'Civilization_Leaders',
    rows: [{ CivilizationType: civType, LeaderheadType: leaderType }],
  });

  // Starting-location bias and its preferred religion: lists (format 8), one presence row each, written when set.
  const regionPriority = start.priority;
  const regionAvoid = start.avoid;
  const religion = civReligion(civ);
  if (start.ocean) tables.push({ name: 'Civilization_Start_Along_Ocean', rows: [{ CivilizationType: civType, StartAlongOcean: 1 }] });
  if (start.river) tables.push({ name: 'Civilization_Start_Along_River', rows: [{ CivilizationType: civType, StartAlongRiver: 1 }] });
  if (regionPriority.length > 0) tables.push({ name: 'Civilization_Start_Region_Priority', rows: regionPriority.map((r) => ({ CivilizationType: civType, RegionType: r })) });
  if (regionAvoid.length > 0) tables.push({ name: 'Civilization_Start_Region_Avoid', rows: regionAvoid.map((r) => ({ CivilizationType: civType, RegionType: r })) });
  if (religion) tables.push({ name: 'Civilization_Religions', rows: [{ CivilizationType: civType, ReligionType: religion }] });

  // Its leader's row is written fresh: every personality box, at its starting value where it sets none (6 or 5, as the
  // format-8 factory filled them), then its other leader settings.
  const leaderOwn = writableExtraColumns('Leaders', civ.ext.leader.columns);
  tables.push({
    name: 'Leaders',
    ...(leaderScene ? {} : { comment: `ArtDefineTag is a placeholder. SQL/Civ_${file}_Art.sql replaces it with the leader scene this mod uses.` }),
    rows: [
      {
        Type: leaderType,
        Description: leaderKey,
        Civilopedia: leaderPediaKey,
        CivilopediaTag: leaderPediaTag,
        // Its own still scene, or replaced by the companion SQL file with the borrowed leader scene.
        ArtDefineTag: leaderScene ?? 'Alexander_Scene.xml',
        ...Object.fromEntries(PERSONALITY_FIELDS.map((f) => [f.column, (leaderValue(civ, f.column) ?? null) as string | number | boolean | null])),
        PortraitIndex: 0,
        IconAtlas: leaderAtlas,
        ...leaderOwn,
      },
    ],
  });

  // Its leader's goals and attitudes (lists since format 8): every one, the starting 5 where it sets none (the game
  // expects a row per approach, and a goal with no row counts as 0 to the AI), its own value where it does.
  for (const [table, key, value] of [
    ['Leader_MajorCivApproachBiases', 'MajorCivApproachType', 'Bias'],
    ['Leader_MinorCivApproachBiases', 'MinorCivApproachType', 'Bias'],
    ['Leader_Flavors', 'FlavorType', 'Flavor'],
  ] as const) {
    const spec = childTableSpec(table)!;
    const rows = rowsAfterList(spec, undefined, civ.lists?.[table] ?? {}, { component: civ });
    tables.push({ name: table, rows: rows.map((r) => ({ LeaderType: leaderType, [key]: String(r[key]), [value]: Number(r[value]) })) });
  }

  tables.push({
    name: 'Leader_Traits',
    rows: [{ LeaderType: leaderType, TraitType: traitType }],
  });

  const traitRow: Record<string, string | number | boolean | null> = {
    Type: traitType,
    Description: traitKey,
    ShortDescription: traitShortKey,
  };
  // Its settings, 0, No and blank left out so a column added but never filled in (from the advanced any-column
  // picker) never emits `Column = ''`. Traits.FreeBuilding is *Building-type*-valued (unlike Buildings.FreeBuilding,
  // which is a BuildingClass): the chosen building, written as it is. Its free unit and that unit's technology are
  // written in the companion SQL below.
  const traitColumns = writtenTraitColumns(civ.ext.ability.columns);
  // A free unit naming this mod's unit is written as the class the game gets (core/itemView.ts classAsWritten).
  if (typeof traitColumns.FreeUnit === 'string') traitColumns.FreeUnit = classAsWritten('Traits', 'FreeUnit', traitColumns.FreeUnit, viewsOfCtx(ctx)) as string;
  for (const [col, val] of Object.entries(traitColumns)) {
    if (SQL_TRAIT_COLUMNS.has(col)) continue;
    // A Yes/No column is written as the game's own XML writes it ("true").
    traitRow[col] = TRAIT_FLAGS.has(col) ? Boolean(Number(val) || val === true) : val;
  }
  tables.push({ name: 'Traits', rows: [traitRow] });

  // Companion SQL: borrow the visual identity of an existing civ + leader.
  // "Looks like" not chosen yet (validation warns): Greece and Alexander, the
  // old default, so the mod still loads. A scene left empty follows Looks like.
  const { civ: borrowCiv, leader: borrowLeader } = borrowedLook(civ);
  // A civilization or leader of a downloadable pack or an expansion may be missing for a player who lacks it (when
  // the mod does not require it): its art then falls back to Greece and Alexander's instead of going empty
  //. One of the base game's always exists, so it is borrowed plainly.
  const civPackage = (type: string) => DB_CIVILIZATIONS.find((c) => c.type === type)?.requiresPackage ?? null;
  const leaderPackage = (type: string) => DB_CIVILIZATIONS.find((c) => c.leader === type)?.requiresPackage ?? null;
  const fromCiv = (col: string) => (civPackage(borrowCiv) ? borrowOr('Civilizations', col, 'Type', borrowCiv, DEFAULT_LOOKS_LIKE.civ) : borrow('Civilizations', col, 'Type', borrowCiv));
  const cityLook = cityLookOf(civ.columns);
  const sqlStatements: string[] = [];
  sqlStatements.push(
    updateStatement('Civilizations', 'Type', civType, {
      ArtDefineTag: fromCiv('ArtDefineTag'),
      ...Object.fromEntries(CITY_LOOK_COLUMNS.flatMap((col) => (ownStyle(col) ? [] : [[col, fromCiv(col)]]))),
      ...(mapImage ? {} : { MapImage: fromCiv('MapImage') }),
      ...(domImage ? {} : { DawnOfManImage: fromCiv('DawnOfManImage') }),
    })
  );
  // A leader with its own scene keeps the scene written with it in the XML.
  if (!leaderScene) {
    sqlStatements.push(
      updateStatement('Leaders', 'Type', leaderType, {
        ArtDefineTag: leaderPackage(borrowLeader) ? borrowOr('Leaders', 'ArtDefineTag', 'Type', borrowLeader, DEFAULT_LOOKS_LIKE.leader) : borrow('Leaders', 'ArtDefineTag', 'Type', borrowLeader),
      })
    );
  }
  // Traits.FreeUnit is *UnitClass*-valued: granting a free unit by its class lets a unique-unit class override then
  // swap in the civ's own version. It may name a unit class this mod makes in SQL, so it is written here, after
  // every XML file, with the technology that gives it (a plain tech literal; written only with a free unit, as it
  // gives nothing alone).
  const freeUnit = traitColumns.FreeUnit;
  if (freeUnit !== undefined) {
    const tech = traitColumns.FreeUnitPrereqTech;
    const sets: Record<string, SqlValue> = { FreeUnit: freeUnit, ...(tech !== undefined ? { FreeUnitPrereqTech: tech } : {}) };
    sqlStatements.push(
      `-- Unique ability grants a free unit (its class)${tech !== undefined ? ` once ${String(tech)} is researched` : ''} (Traits.FreeUnit); a unique-unit class override swaps in the civ's version.`,
      updateStatement('Traits', 'Type', traitType, sets)
    );
  }
  // Its music at peace and at war: the program plays the recordings its SoundtrackTag names, and with none it looks for
  // some named after the civilization's own Type, which a new one does not have (art-sounds-map-scripts.md, "A
  // civilization with no music"). Recordings of its own write their tag themselves (packPlan.ts).
  const ownMusic = ownMusicMoods(ctx.project, civ.id);
  const soundtrack = soundtrackOf(civ);
  const music = soundtrack.tag;
  if (music && !ownMusic.peace && !ownMusic.war) {
    sqlStatements.push(
      '-- The music while playing as it, named after one of the game\'s own sets (SONG_<name>_PEACE_1, …). No recording is copied.',
      updateStatement('Civilizations', 'Type', civType, { SoundtrackTag: music })
    );
  }
  markWorded(ctx, 'Civilizations', ['SoundtrackTag']);
  // Its leader's theme in diplomacy: the program plays AS2D_LEADER_MUSIC_<leader>_PEACE and _WAR and nothing in their
  // place, so the moods it has no recording for are given a game leader's theme under those names.
  const ownTheme = ownThemeMoods(civ);
  const theme = leaderTheme(civ);
  const themeRows = theme ? leaderThemeSql(leaderType, theme, (['peace', 'war'] as const).filter((mood) => !ownTheme[mood])) : [];
  // Never a column the app writes itself (its identity, texts, colours, art), as on every other kind.
  const extras = writableExtraColumns('Civilizations', civ.columns);
  delete extras.SoundtrackTag;
  if (Object.keys(extras).length > 0) {
    sqlStatements.push(updateStatement('Civilizations', 'Type', civType, extras));
  }

  // Child rows this civilization, its leader or its unique ability adds
  // (ItemEditBase.lists), written with them in the XML. A row naming a
  // promotion, unit or building this project makes goes in the companion SQL
  // instead (as the free promotions above do), since that row may not exist yet
  // when the XML runs.
  const parents = { CivilizationType: civType, LeaderType: leaderType, TraitType: traitType };
  // Words a list holds are written as game text, a key per row on the row the list hangs on.
  const words = itemWordsWriter(t, (spec) => parents[spec.parent as keyof typeof parents]);
  // (Its names, start bias, religion and leader's goals and attitudes are written above, as format 7 wrote them.)
  const others = Object.fromEntries(Object.entries(civ.lists ?? {}).filter(([table]) => !WRITTEN_ABOVE.has(table)));
  // Its leader's goals and attitudes (and their starting rows, `startsWith`) are written above; its leader's lines
  // (Diplomacy_Responses, no starting rows) are written here, each line's words under a key of its own.
  const childRows = freshChildRows({ ...civ, lists: others }, { CivilizationType: civType, LeaderType: leaderType, TraitType: traitType }, words, projectTypes(ctx), WRITTEN_ABOVE, ownNamesIn(viewsOfCtx(ctx)));
  tables.push(...childRows.tables);
  sqlStatements.push(...childRows.sqlStatements);
  if (themeRows.length > 0) sqlStatements.push(`-- Its leader's theme in diplomacy: the game's own sound, by the name the game looks for. No recording is copied.` +
    (theme?.standIn ? `\n-- The lines with WHERE NOT EXISTS are for a game without ${theme.leader}: there it is ${theme.standIn}'s theme.` : ''), ...themeRows);

  const sqlFiles: GeneratedTextFile[] = [
    {
      path: `SQL/Civ_${file}_Art.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header:
          `${FIVE_CAM_STAMP}\n` +
          `${civ.name}: borrow in-game 3D art${mapImage ? '' : ' and map imagery'} from ${borrowCiv}${leaderScene ? ` (its leader's scene is its own, ${leaderScene})` : ` / ${borrowLeader}`}.\n` +
          `Borrowing existing art is what lets this mod work without custom 3D assets.`,
        statements: sqlStatements,
      }),
    },
    ...sceneFiles,
  ];

  const named = (type: string) => nameOf(ctx, type);
  // A box's words (fieldLabels.ts), for lines that name the box they say.
  const L = (key: string) => fieldLabel('civilization', key)?.label ?? key;
  // A box of its ability's settings, by its column's words (tableFields/traits.ts).
  const T = (column: string) => columnLabel('Traits', column);
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  const lookCiv = named(borrowCiv);
  const lookLeader = named(borrowLeader);
  // What it shows of its own instead of the borrowed: its leader's still picture (it wins over a chosen scene), its map picture.
  const looksWords = [
    animatedScene ? 'its own animated scene' : leaderScene ? `its leader’s own picture in diplomacy, not a scene` : `${possessive(lookLeader)} diplomacy scene`,
    ...(mapImage ? ['its own map picture, in the game’s frame'] : []),
  ].join('; ');
  const traitName = civ.ext.ability.name.trim() || `${possessive(civ.name)} ability`;
  const traitSettings = Object.entries(traitColumns).filter(([col]) => !OWN_LINE_TRAIT_COLUMNS.has(col));
  // Its unique ability's settings are worded on one line of their own below.
  markWorded(ctx, 'Traits', [...traitSettings.map(([col]) => col), ...OWN_LINE_TRAIT_COLUMNS]);
  // Its leader's personality is said on its "How the AI plays" line.
  markWorded(ctx, 'Leaders', PERSONALITY_FIELDS.map((f) => f.column));
  const freeBuilding = typeof traitColumns.FreeBuilding === 'string' ? traitColumns.FreeBuilding : undefined;
  const freeUnitClass = typeof freeUnit === 'string' ? freeUnit : undefined;
  const freeUnitTech = typeof civ.ext.ability.columns.FreeUnitPrereqTech === 'string' && civ.ext.ability.columns.FreeUnitPrereqTech ? civ.ext.ability.columns.FreeUnitPrereqTech : undefined;
  pushExplain(ctx, {
    title: `Civilization: ${civ.name}`,
    details: [
      // What it adds, each under the words of its box.
      // Its leader's name and its ability's name and description are said with its other words ("Its words", index.ts).
      `Adds a civilization, with its leader${civ.ext.leader.name.trim() ? '' : ' (no name yet)'} and its unique ability${civ.ext.ability.name.trim() ? '' : ` (called ${traitName} until you name it)`}. ${L('name')}: ${civ.name.trim() || 'none yet'}.`,
      `${plural(cityNames.words.length, 'city name', 'city names')}, ${spyNames.words.length ? plural(spyNames.words.length, 'spy name', 'spy names') : `no spy names of its own (its spies are called “${STAND_IN_SPY_NAME}”)`} and two colours.`,
      startingKitWords(ctx, civ),
      // What the game gets for the words it leaves blank (the words it has are said in "Its words", index.ts).
      ...madeFromName(civ, L),
      ...(textOf(civ, 'DawnOfManQuote') ? [] : [`${L('texts.DawnOfManQuote')}: empty, so the loading screen says “${blankDawnOfMan(civ)}”`]),
      // Not chosen yet (the editor warns): the fallback is said as one, not as a choice.
      civ.ext.borrowArtFromCiv ? `Looks like ${lookCiv} (${looksWords}).` : `Looks like ${lookCiv} (${looksWords}) until you choose what it looks like.`,
      `${L('cityLook')}: ${
        cityLook
          ? (CITY_LOOK_OPTIONS.find((o) => o.value === cityLook.id)?.label ?? cityLook.label)
          : CITY_LOOK_COLUMNS.some((col) => civ.columns[col] !== undefined)
            ? 'a mix of its own that is not one of the game’s looks'
            : `as ${possessive(lookCiv)}`
      }.`,
      `${L('SoundtrackTag')}: ${musicWords(soundtrack.words + (soundtrack.chosen ? '' : `, following ${L('ext.borrowArtFromCiv')}`), ownMusic)}.`,
      `${L('ext.leaderMusic')}: ${musicWords(leaderThemeWords(civ), ownTheme)}.`,
      civ.assets.icon
        ? 'Your icon is resized for every place the game shows it.'
        : 'No icon imported yet: the game shows a plain stand-in until you import one (the mod still works).',
      ...(traitSettings.length > 0
        ? [`${traitName}: ${traitSettings.map(([col, v]) => (TRAIT_FLAGS.has(col) ? columnLabel('Traits', col) : labelledValue(columnLabel('Traits', col), v) + wholeHundredsNote('Traits', col, v))).join(', ')}.`]
        : []),
      ...(Number(traitColumns.CityStateFriendshipModifier) > 0 ? ['Its units may also enter city-states’ land freely: any bonus to city-state influence gives that.'] : []),
      ...(freeBuilding ? [`${T('FreeBuilding')}: ${named(freeBuilding)}, wherever it could be built.`] : []),
      // A free unit with no technology is given at the start (CvPlayer::initFreeUnits); a technology alone gives nothing.
      ...(freeUnitClass
        ? [
            `${T('FreeUnit')}: ${classValueWords(ctx, 'Traits', 'FreeUnit', String(civ.ext.ability.columns.FreeUnit))}, ${freeUnitTech ? `${lower(T('FreeUnitPrereqTech'))} ${named(freeUnitTech)}` : 'given at the start'}` +
              ' (if this civilization has its own version of that unit, it gets that one).',
          ]
        : freeUnitTech
          ? [`${T('FreeUnitPrereqTech')} ${named(freeUnitTech)}: no free unit is chosen, so it gives nothing.`]
          : []),
      // Its ability's lists (format 8) are worded with its other lists below.
      aiPlayWords(civ),
      // Its names, start bias, religion and leader's goals and attitudes, worded as lists are (format 8).
      ...[...WRITTEN_ABOVE].flatMap((table) => {
        const spec = childTableSpec(table);
        const edit = civ.lists?.[table];
        return spec && edit && ((edit.added?.length ?? 0) > 0 || (edit.removed?.length ?? 0) > 0) ? explainChildRows(spec, edit, undefined, { component: civ }) : [];
      }),
      ...childRows.details,
    ],
    technical: [
      `Names in the game: ${civType} (civilization), ${leaderType} (leader), ${traitType} (unique ability).`,
      `Files: XML/Civ_${file}.xml; SQL/Civ_${file}_Art.sql, which copies the look of ${borrowCiv}${leaderScene ? '' : ` and ${borrowLeader}`}.`,
      ...(animatedScene ? [`Animated leader scene in Maps and media: Art/${animatedScene}.`] : leaderScene ? [`Leader scene: Art/${leaderScene} (a still scene, <LeaderScene FallbackImage>), its picture ${sizeWords('leaderScene')}.`] : []),
      ...(mapImage ? [`Map picture: Art/${mapImage}, ${sizeWords('map')}.`] : []),
      `Icon: atlas ${civAtlas}, ${ATLAS_SIZES.standard.join('/')} px DDS files.`,
      writesToWords([...new Set(tables.map((t) => t.name))]),
    ],
  });

  return { tables, sqlFiles };
}

/** The full name and adjective a civilization gets from its name while it leaves them blank, in its boxes' words. */
function madeFromName(civ: CivilizationComponent, L: (key: string) => string): string[] {
  const parts = [
    ...(textOf(civ, 'Description') === '' ? [`${L('texts.Description').toLowerCase()} ${empireName(civ.name)}`] : []),
    ...(textOf(civ, 'Adjective') === '' ? [`${L('texts.Adjective').toLowerCase()} ${withoutArticle(civ.name)}`] : []),
  ];
  return parts.length > 0 ? [`Made from its name: ${parts.join('; ')}.`] : [];
}
