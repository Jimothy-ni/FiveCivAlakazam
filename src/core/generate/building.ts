/**
 * Building generator.
 *
 * A new building is cloned via SQL from an existing one at activation time
 * (keeping its yields and AI flavors correct across patches/DLC), then the
 * user's yields, requirements and grants are layered on. It is registered as a
 * civ's unique replacement, a one-in-the-world wonder, or its own class.
 */

import { buildingLimits, buildingLimitWords } from '../buildingLimits';
import { addAudio } from './audio';
import type { BuildingComponent } from '../types';
import { componentTypeName, toFileFragment, txtKey } from '../ids';
import { writableExtraColumns } from '../schema/managedColumns';
import { possessive, messageHead } from '../format';
import { cloneChildRowsStatements, cloneRowStatements, renderSqlScript, sqlQuote, updateStatement } from '../emit/sql';
import { cloneClassStatements } from './rows';
import { BUILDING_PLACEMENTS } from '../schema/civ5data';
import { BUILDING_BY_TYPE } from '../schema/catalog';
import { copiedChildTables } from '../schema/cloneCoverage';
import {
  addItemName,
  emptyCopiesNote,
  addPortraitIcon,
  classValueWords,
  viewsOfCtx,
  FIVE_CAM_STAMP,
  markWorded,
  nameOf,
  ownValuesLine,
  pushExplain,
  resolveCivType,
  startingValue,
  theNameOf,
  whoCanBuildWords,
  pictureJob,
  wonderSplashFile,
  type Ctx,
  type GeneratedTextFile,
  writesToWords,
} from './shared';
import { pictureFitOf, sizeWords } from '../art/pictures';
import { childRowsSql, itemWordsWriter, editedListTables, keptEffectsLine } from './childRows';
import { columnLabel } from '../schema/tableFields';
import { classAsWritten, freeOnlyGreatWorkCount, itemView } from '../itemView';
import { isOn } from '../schema/greatWorks';
import { ownFlagOn, ownNumber, ownText } from '../ownColumns';
import { helpTextOf, textOf } from '../types';
import { BUILDING_ART_COLUMNS, buildingArtPlacement } from '../schema/derivedColumns';

// The Building_* child tables the clone copies are declared once in the
// clone-coverage catalogue (src/core/schema/cloneCoverage), so the audit file's
// list of them stays in lock-step with what this generator emits.

export function generateBuilding(ctx: Ctx, b: BuildingComponent): GeneratedTextFile[] {
  const file = toFileFragment(b);
  const buildingType = componentTypeName('building', b, ctx.prefix);
  const t = ctx.text;

  const nameKey = addItemName(ctx, b, txtKey(buildingType));
  const helpKey = t.add(txtKey(buildingType, 'HELP'), helpTextOf(b) || b.name);
  const strategyKey = t.add(txtKey(buildingType, 'STRATEGY'), textOf(b, 'Strategy') || helpTextOf(b) || b.name);
  const pediaKey = t.add(txtKey(buildingType, 'PEDIA'), textOf(b, 'Civilopedia') || helpTextOf(b) || b.name);
  // A wonder's quote, in words: a text key of its own; none keeps the quote of the building it is based on.
  const quote = (textOf(b, 'Quote') ?? '').trim();
  // A quote that is a text key (an older project's Quote extra column, moved here on load) names
  // the game's own text, as that column did; anything else is the quote's words.
  const quoteKey = !quote ? null : /^TXT_KEY_[A-Z0-9_]+$/.test(quote) ? quote : t.add(txtKey(buildingType, 'QUOTE'), quote);

  const overrides: Record<string, string | number | boolean | null> = {
    Type: buildingType,
    Description: nameKey,
    Help: helpKey,
    Strategy: strategyKey,
    Civilopedia: pediaKey,
  };
  if (quoteKey) overrides.Quote = quoteKey;
  // A World Wonder, like every base one, cannot be bought and always survives
  // conquest (HurryCostModifier -1, ConquestProb 100), whatever the source was.
  if (b.ext.availability.mode === 'wonder') {
    overrides.HurryCostModifier = -1;
    overrides.ConquestProb = 100;
  }
  // A National Wonder, like every base one (the Heroic Epic, National College, …),
  // cannot be bought and is never captured (HurryCostModifier -1, ConquestProb 0).
  if (b.ext.availability.mode === 'national') {
    overrides.HurryCostModifier = -1;
    overrides.ConquestProb = 0;
  }
  // Nobody builds it: it is only given free (a unique ability's or policy's free
  // building, the carrier-building pattern). Cost -1 with FaithCost 0 is how the
  // game marks a building no one can build or buy with production or faith
  // (Buildings.csv: Monastery and Cathedral are -1 with a faith price; the
  // International Space Station -1 with HurryCostModifier -1). It is never
  // captured, and has no technology to wait for unless one is chosen.
  const freeOnly = b.ext.availability.mode === 'freeOnly';
  if (freeOnly) {
    overrides.Cost = -1;
    overrides.FaithCost = 0;
    overrides.HurryCostModifier = -1;
    overrides.NeverCapture = 1;
    overrides.ConquestProb = 0;
    // No free start era (harmless either way: core/itemView.ts HOOK_COLUMNS says why). Its upkeep is its box's:
    // choosing "Only given free" sets it to 0 (the editor's building hooks), a blank keeps its base's.
    overrides.FreeStartEra = null;
  }
  // Its own boxes (its cost, upkeep, technology, specialist and Great Work slots, enhancing technology, free building
  // by class, placement rules and every other column it sets) are written after what its availability writes, and win,
  // but for a building only given free: no cost (whatever its cost box holds, kept for when it is buildable again), and
  // with no Great Work slots of its own or its base's -1, hidden from the city screen's list of buildings: that list
  // shows a building only when its Great Work count is 0, and its Great Works section only when above 0 (the game's
  // CityView.lua), so -1 shows it in neither. Every use in the game code loops up to the count or tests it above 0
  // (CvBuildingClasses.cpp, CvCultureClasses.cpp), so -1 changes nothing else. The columns the app writes itself
  // are left out (an older project may hold one; validation says so).
  const own = writableExtraColumns('Buildings', b.columns);
  // A free building naming this mod's building is written as the class the game gets (core/itemView.ts classAsWritten).
  if (typeof own.FreeBuilding === 'string') own.FreeBuilding = classAsWritten('Buildings', 'FreeBuilding', own.FreeBuilding, viewsOfCtx(ctx)) as string;
  Object.assign(overrides, own);
  // A model of the game's brings where the city places it and its art variations, as that building has them
  // (CvDllBuildingInfo.h 31, 35-37; DisplayPosition above 0 places it as a wonder's model, CvCity.cpp 1026-1033).
  const placement = buildingArtPlacement(own.ArtDefineTag);
  if (placement) for (const c of BUILDING_ART_COLUMNS) overrides[c] = placement[c];
  // The theming bonus's tooltip while its Great Works are not themed (CvCultureClasses.cpp 4800-4806).
  const theming = textOf(b, 'ThemingBonusHelp').trim();
  if (theming) overrides.ThemingBonusHelp = t.add(txtKey(buildingType, 'THEMING_HELP'), theming);
  if (freeOnly) overrides.Cost = -1;
  const hiddenSlots = freeOnlyGreatWorkCount(b, viewsOfCtx(ctx));
  if (hiddenSlots !== undefined) overrides.GreatWorkCount = hiddenSlots;
  if (b.assets.icon) {
    addPortraitIcon(ctx, { type: buildingType, name: `Building${file}`, assetId: b.assets.icon, overrides });
  }
  const recording = addAudio(ctx, b, 'wonderAudio', buildingType);
  if (recording) overrides.WonderSplashAudio = recording;
  // Its own wonder picture (art/pictures.ts): the popup draws the file at its own size (WonderPopup.lua 48).
  const splash = b.assets.wonderSplash ? wonderSplashFile(ctx.project.properties.guid, `Building${file}`) : null;
  if (splash && b.assets.wonderSplash) {
    overrides.WonderSplashImage = splash;
    ctx.imageJobs.push(pictureJob('wonderSplash', b.assets.wonderSplash, splash, pictureFitOf(b.assets, 'wonderSplash')));
  }

  const statements: string[] = [];
  statements.push(`-- #) Clone ${b.row.new} with this mod's identity and changes.`);
  statements.push(
    ...cloneRowStatements({ table: 'Buildings', keyColumn: 'Type', sourceType: b.row.new, overrides, bumpIdColumn: 'ID' })
  );
  statements.push('');
  const { copied: buildingChildTables, skipped: skippedChildTables } = copiedChildTables('building', b.row.noCopiedEffects);
  statements.push(
    skippedChildTables.length > 0
      ? `-- #) Clone AI flavours only: this building starts with none of ${b.row.new}'s effects.`
      : `-- #) Copy the lists of ${b.row.new}: yields, specialists, what it needs, what computer players want of it, and the rest.`
  );
  statements.push(...emptyCopiesNote(b.row.new, buildingChildTables.length));
  for (const child of buildingChildTables) {
    statements.push(
      ...cloneChildRowsStatements({ table: child.table, parentColumn: child.parentColumn, sourceType: b.row.new, newType: buildingType })
    );
  }

  if (b.ext.availability.mode === 'unique') {
    const civType = resolveCivType(ctx, b.ext.availability.civilizationComponentId);
    if (civType) {
      statements.push('');
      statements.push(`-- #) Register as the unique replacement for ${b.row.new}'s building class for ${civType}.`);
      statements.push(
        `INSERT INTO Civilization_BuildingClassOverrides (CivilizationType, BuildingClassType, BuildingType)\n` +
          `SELECT ${sqlQuote(civType)}, BuildingClass, ${sqlQuote(buildingType)} FROM Buildings WHERE Type = ${sqlQuote(buildingType)};`
      );
    } else {
      ctx.warnings.push({
        severity: 'warning',
        componentId: b.id,
        field: 'ext.availability',
        message: `${messageHead(b.name)}only one civilization may build this building, but none is chosen yet. Under “Who can build it?”, choose the civilization or Everyone.`,
      });
    }
  } else {
    const classType = componentTypeName('buildingClass', b, ctx.prefix);
    statements.push('');
    statements.push(
      b.ext.availability.mode === 'wonder'
        ? `-- #) Give it its own building class, copied from ${b.row.new}'s and capped at one in the world: a World Wonder.`
        : b.ext.availability.mode === 'national'
          ? `-- #) Give it its own building class, copied from ${b.row.new}'s and capped at one per civilization: a National Wonder.`
          : freeOnly
            ? `-- #) Give it its own building class with no limits, copied from ${b.row.new}'s; no one can build it (Cost -1), it is only given free.`
            : `-- #) Give it its own building class so every civilization can construct it, copied from ${b.row.new}'s with no limit on how many are built.`
    );
    statements.push(
      ...cloneClassStatements({
        table: 'BuildingClasses',
        sourceClass: `(SELECT BuildingClass FROM Buildings WHERE Type = ${sqlQuote(b.row.new)})`,
        sets: {
          Type: classType,
          Description: nameKey,
          DefaultBuilding: buildingType,
          ...buildingLimits(b.ext.availability.mode),
        },
      })
    );
    statements.push(updateStatement('Buildings', 'Type', buildingType, { BuildingClass: classType }));
    // Given free at once: no technology to wait for, unless one was chosen.
    if (freeOnly && own.PrereqTech === undefined) statements.push(updateStatement('Buildings', 'Type', buildingType, { PrereqTech: { rawSql: 'NULL' } }));
  }

  // Child rows this building adds or removes (ItemEditBase.lists), after every other row is in place.
  const childRows = childRowsSql(b, buildingType, b.row.new, itemWordsWriter(t, buildingType), { project: ctx.project, prefix: ctx.prefix });
  statements.push(...childRows.statements);

  const base = theNameOf(ctx, b.row.new);
  // The building a unique one replaces: the class's ordinary building (the Library for a Royal Library).
  const replaced = theNameOf(ctx, BUILDING_BY_TYPE.get(b.row.new)?.replaces ?? b.row.new);
  // Its own boxes, each from the base's value to the new one. A building only
  // given free has no cost and, unless one is chosen, no technology: those boxes are not its own values.
  // From the value it copies: its base with this mod's changes to it, as the editor's Keep and the SQL.
  const baseOf = (column: string) => startingValue(ctx, b, column);
  // The slots, placement, free building and enhancing technology have lines of their own below.
  const ownLine = ownValuesLine(
    ctx,
    Object.entries(own)
      .filter(([column]) => !WORDED_BELOW.has(column) && !(freeOnly && column === 'Cost'))
      .map(([column, value]) => ({ table: 'Buildings', column, base: freeOnly && column === 'PrereqTech' ? null : baseOf(column), value, none: value === null }))
  );
  markWorded(ctx, 'Buildings', [...WORDED_BELOW, ...(freeOnly ? ['Cost'] : [])]);
  const specialistType = ownText(b, 'SpecialistType');
  const specialistCount = ownNumber(b, 'SpecialistCount');
  const greatWorkSlotType = ownText(b, 'GreatWorkSlotType');
  const greatWorkCount = ownNumber(b, 'GreatWorkCount');
  const freeBuilding = ownText(b, 'FreeBuilding');
  const enhancedYieldTech = ownText(b, 'EnhancedYieldTech');
  const tables = [
    'Buildings',
    ...buildingChildTables.map((c) => c.table),
    b.ext.availability.mode === 'unique' ? 'Civilization_BuildingClassOverrides' : 'BuildingClasses',
    ...editedListTables(b),
  ];
  pushExplain(ctx, {
    title: `Building: ${b.name}`,
    details: [
      skippedChildTables.length > 0
        ? `Starts without ${possessive(base)} extra effects. Basic values such as cost and technology still carry over unless changed.`
        : `Based on ${base}: it starts with what ${base} has.`,
      whoCanBuildWords(ctx, b.ext.availability, replaced),
      ...(b.ext.availability.mode === 'unique' || b.ext.availability.mode === 'everyone' && BUILDING_BY_TYPE.get(b.row.new)?.kind?.endsWith('Wonder')
        ? [buildingLimitWords(b.row.new, b.ext.availability.mode)] : []),
      ...(ownLine ? [ownLine] : []),
      // Its lists' changes (yields, free units, …) are worded with its other lists below; what they leave of its base's here.
      ...keptEffectsLine(b, itemView(b, viewsOfCtx(ctx)), base),
      // Its slots, placement, free building and enhancing technology, each led by its box's words (columnWords).
      ...slotsWords(ctx, specialistType, specialistCount, base, 'SpecialistType', 'SpecialistCount'),
      ...slotsWords(ctx, greatWorkSlotType, greatWorkCount, base, 'GreatWorkSlotType', 'GreatWorkCount'),
      ...placementExplain(ctx, b, base),
      ...(freeBuilding ? [`${columnLabel('Buildings', 'FreeBuilding')}: ${classValueWords(ctx, 'Buildings', 'FreeBuilding', freeBuilding)}, once it is built.`] : []),
      ...(enhancedYieldTech ? [`${columnLabel('Buildings', 'EnhancedYieldTech')}: ${nameOf(ctx, enhancedYieldTech)}; its extra yields switch on once it is researched.`] : []),
      ...childRows.details,
    ],
    technical: [
      `Name in the game: ${buildingType}.`,
      `File: SQL/Building_${file}.sql, which copies ${b.row.new} when the game loads.`,
      writesToWords([...new Set(tables)]),
      ...(splash ? [`Wonder picture: Art/${splash}, ${sizeWords('wonderSplash')}.`] : []),
    ],
  });

  return [
    {
      path: `SQL/Building_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\nNew building "${b.name}" (${buildingType}), based on ${b.row.new}.`,
        statements,
      }),
    },
  ];
}

/** Columns its own lines word (the slots, placement, free building and enhancing technology), not its "own values" line. */
const WORDED_BELOW: ReadonlySet<string> = new Set([
  'SpecialistType',
  'SpecialistCount',
  'GreatWorkSlotType',
  'GreatWorkCount',
  'FreeBuilding',
  'EnhancedYieldTech',
  ...BUILDING_PLACEMENTS.map((p) => p.column),
]);

/**
 * "Specialist kind: Merchant; specialist slots: 2.": a kind of slot and how many, each led by its box's words; a kind
 * with no count of its own keeps its base's count, a count with no kind its base's kind.
 */
function slotsWords(ctx: Ctx, kind: string | undefined, count: number | undefined, base: string, kindColumn: string, countColumn: string): string[] {
  const kindLabel = columnLabel('Buildings', kindColumn);
  const countLabel = columnLabel('Buildings', countColumn);
  if (kind && count !== undefined) return [`${kindLabel}: ${nameOf(ctx, kind)}; ${countLabel.toLowerCase()}: ${count}.`];
  if (kind) return [`${kindLabel}: ${nameOf(ctx, kind)}, as many as ${base} has.`];
  if (count !== undefined) return [`${countLabel}: ${count}.`];
  return [];
}

/** Its placement rules set Yes (required) or No (no longer required), in the editor's order, each led by its box's words. */
function placementExplain(ctx: Ctx, b: BuildingComponent, base: string): string[] {
  const label = (column: string) => BUILDING_PLACEMENTS.find((bp) => bp.column === column)?.label ?? column;
  const set = BUILDING_PLACEMENTS.map((p) => p.column).filter((column) => b.columns[column] !== undefined && b.columns[column] !== null && b.columns[column] !== '');
  const required = set.filter((column) => ownFlagOn(b, column));
  const cleared = set.filter((column) => !ownFlagOn(b, column));
  const out: string[] = [];
  if (required.length > 0) out.push(`Placement: ${required.map((c) => `${label(c)} required`).join('; ')}.`);
  // "No longer" only of a rule its base has: a box set to Not required on one that never needed it changes nothing.
  const before = itemView(b, viewsOfCtx(ctx)).before();
  const had = (column: string) => isOn(before?.get(column));
  const lifted = cleared.filter(had);
  const same = cleared.filter((c) => !had(c));
  if (lifted.length > 0) out.push(`Placement: ${lifted.map((c) => `${label(c)} no longer required`).join('; ')} (needed for ${base}).`);
  if (same.length > 0) out.push(`Placement: ${same.map((c) => `${label(c)} not required`).join('; ')}, as for ${base}.`);
  return out;
}
