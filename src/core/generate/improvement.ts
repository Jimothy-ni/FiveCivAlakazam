/**
 * Improvement generator.
 *
 * A tile improvement. It clones an existing improvement via SQL for its 3D art
 * and column defaults, then sets the new improvement's terrains, tile yields and
 * a Builds + Unit_Builds build action. Coast/ocean improvements are flagged as
 * water builds so the action is offered on water.
 *
 * How it is built (`improvementBuildStyle`): a worker build takes turns (`Builds.Time`); an instant build is written
 * the way every base Great Person and Work Boat build is (Builds.csv: `Time` empty, `Kill` 1), with
 * `Improvements.CreatedByGreatPerson` 1 when a builder is a Great Person, as the Academy, Customs House, Manufactory,
 * Citadel and Holy Site have. What the game then does with such a build (one turn, the unit used up) is game test G3;
 * the rows are the base game's.
 */

import { KEY_COLUMN_NAMES } from '../schema/tableFields/keyWords';
import { andList, plural, withArticle, messageHead } from '../format';
import type { ImprovementComponent } from '../types';
import { atlasName, componentTypeName, toFileFragment, txtKey } from '../ids';
import { writableExtraColumns } from '../schema/managedColumns';
import { borrow, cloneRowStatements, renderSqlScript, sqlQuote, updateStatement } from '../emit/sql';
import { addAmbience } from './audio';
import { addPortraitIcon, describeYield, FIVE_CAM_STAMP, markWorded, nameOf, pushExplain, resolveCivType, theNameOf, viewsOfCtx, whoCanBuildWords, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { childRowsSql, itemWordsWriter, editedListTables } from './childRows';
import { ownFlagOn } from '../ownColumns';
import { columnLabel } from '../schema/tableFields';
import { viewOfType } from '../itemView';
import { WATER_TERRAINS } from '../schema/civ5data';
import { HILL_TERRAIN, improvementBuildStyle, improvementList, isGreatPersonBuilder } from '../schema/improvementData';
import { helpTextOf, textOf } from '../types';

/** Turns a Worker takes on Standard speed for a build's `Time`: 100 a turn, its first turn counted twice (CvPlot::changeBuildProgress). */
const workerTurns = (time: number) => Math.max(1, Math.ceil(time / 100) - 1);

export function generateImprovement(ctx: Ctx, imp: ImprovementComponent): GeneratedTextFile[] {
  const file = toFileFragment(imp);
  const impType = componentTypeName('improvement', imp, ctx.prefix);
  const buildType = componentTypeName('build', imp, ctx.prefix);
  const t = ctx.text;

  const nameKey = t.add(txtKey(impType), imp.name);
  const helpKey = t.add(txtKey(impType, 'HELP'), helpTextOf(imp) || imp.name);
  const pediaKey = t.add(txtKey(impType, 'PEDIA'), textOf(imp, 'Civilopedia') || helpTextOf(imp) || imp.name);
  const buildKey = t.add(txtKey(buildType), `Build ${imp.name}`);

  // Coast/ocean improvements are "water builds": the Builds.Water flag (and the
  // Improvements.Water flag) must be set or the action is never offered on water
  // tiles, even with the terrains listed in Improvement_ValidTerrains.
  // Where it can be built is a list (format 8): its terrains and the features it keeps, as it adds them (it copies none).
  const terrains = improvementList(imp, 'Improvement_ValidTerrains');
  const validFeatures = [...new Set(improvementList(imp, 'Improvement_ValidFeatures'))];
  const isWaterTerrain = (terr: string) => WATER_TERRAINS.has(terr);
  const isWaterBuild = terrains.some(isWaterTerrain);
  const builders = (imp.ext.builderUnits ?? []).filter(Boolean);
  const instant = improvementBuildStyle(imp, ctx.project, ctx.prefix) === 'instant';
  const greatPersonBuilt = builders.some((u) => isGreatPersonBuilder(u, ctx.project, ctx.prefix));
  if (isWaterBuild && terrains.some((terr) => !isWaterTerrain(terr))) {
    ctx.warnings.push({
      severity: 'warning',
      componentId: imp.id,
      field: 'Improvement_ValidTerrains',
      message: `${messageHead(imp.name)}it is set for both water and land. The game builds an improvement on one or the other, so this one could not be built on the land. Make two improvements instead.`,
    });
  }

  const overrides: Record<string, string | number | boolean | null> = {
    Type: impType,
    Description: nameKey,
    Civilopedia: pediaKey,
    Help: helpKey,
    // Classify the improvement itself as water/land to match its terrains,
    // regardless of what the cloned source was.
    Water: isWaterBuild ? 1 : 0,
  };
  const views = viewsOfCtx(ctx);
  // A Great Person's improvement is marked as one, as every base improvement a Great Person builds is;
  // written only when the improvement it is based on says otherwise.
  const createdByGreatPerson = greatPersonBuilt ? 1 : 0;
  if (Number(viewOfType('Improvements', imp.row.new, views)?.get('CreatedByGreatPerson') ?? -1) !== createdByGreatPerson) {
    overrides.CreatedByGreatPerson = createdByGreatPerson;
  }
  if (imp.assets.icon) {
    addPortraitIcon(ctx, { type: impType, name: `Improvement${file}`, assetId: imp.assets.icon, overrides });
  }

  if (imp.ext.availability.mode === 'unique') {
    const civType = resolveCivType(ctx, imp.ext.availability.civilizationComponentId);
    if (civType) {
      overrides.SpecificCivRequired = 1;
      overrides.CivilizationType = civType;
    } else {
      ctx.warnings.push({
        severity: 'warning',
        componentId: imp.id,
        field: 'ext.availability',
        message: `${messageHead(imp.name)}only one civilization may build this improvement, but none is chosen yet. Under “Who can build it?”, choose the civilization or Everyone.`,
      });
    }
  } else {
    // Clear any civ lock inherited from the cloned source so anyone can build it, and its civilization, which the game's
    // technology tree, setup screen and Civilopedia go by.
    overrides.SpecificCivRequired = 0;
    overrides.CivilizationType = null;
  }
  // Its own boxes (its pillage gold, "Also on hills" and every other column it sets) win over what the rest writes;
  // the columns the app writes itself are left out (an older project may hold one; validation says so).
  const own = writableExtraColumns('Improvements', imp.columns);
  Object.assign(overrides, own);
  // Its own background sound on the map, a soundscape of its recordings.
  const soundscape = addAmbience(ctx, imp, impType);
  if (soundscape) overrides.WorldSoundscapeAudioScript = soundscape;
  // Hills are a plot shape, not a terrain: they are allowed by a column, which also writes the hills row below.
  const onHills = ownFlagOn(imp, 'HillsMakesValid');
  const hillsSet = own.HillsMakesValid !== undefined && own.HillsMakesValid !== null && own.HillsMakesValid !== '';
  // Said on a line of its own below.
  if (hillsSet) markWorded(ctx, 'Improvements', ['HillsMakesValid']);

  const statements: string[] = [];
  statements.push(`-- #) Clone ${imp.row.new} for its art (ArtDefineTag) and column defaults, with this mod's identity.`);
  statements.push(
    ...cloneRowStatements({ table: 'Improvements', keyColumn: 'Type', sourceType: imp.row.new, overrides, bumpIdColumn: 'ID' })
  );

  const resourceTypes = [...new Set((imp.ext.resourceTypes ?? []).filter(Boolean))];
  if (resourceTypes.length > 0) {
    statements.push('');
    statements.push('-- #) Resources it is built on to work and connect them (Improvement_ResourceTypes), the way a Plantation works Bananas.');
    for (const resource of resourceTypes) {
      // A resource of this mod copied from one of these brings the row with it (./order.ts writes this file first).
      if (viewOfType('Resources', resource, views)?.keptRows('Improvement_ResourceTypes').some((r) => r.ImprovementType === impType)) continue;
      statements.push(
        `INSERT INTO Improvement_ResourceTypes (ImprovementType, ResourceType, ResourceMakesValid, ResourceTrade) VALUES (${sqlQuote(impType)}, ${sqlQuote(resource)}, 1, 1);`
      );
    }
  }

  const resourceYields = (imp.ext.resourceYields ?? []).filter((r) => r.resourceType && r.amount !== 0);
  if (resourceYields.length > 0) {
    statements.push('');
    statements.push('-- #) Extra tile yields when it is built on a resource (Improvement_ResourceType_Yields), as the Mine on Coal.');
    for (const r of resourceYields) {
      statements.push(
        `INSERT INTO Improvement_ResourceType_Yields (ImprovementType, ResourceType, YieldType, Yield) VALUES (${sqlQuote(impType)}, ${sqlQuote(r.resourceType)}, ${sqlQuote(r.yieldType)}, ${r.amount});`
      );
    }
  }

  // An instant build is written as BUILD_ACADEMY, BUILD_FISHING_BOATS and the other
  // Great Person and Work Boat builds are: Time left empty, Kill 1. A
  // worker build takes buildTime, the Farm's 7 turns (700) when blank.
  const cols: [string, string | number][] = [
    ['Type', sqlQuote(buildType)],
    ['Description', sqlQuote(buildKey)],
    ...(instant ? [] : ([['Time', imp.ext.buildTime ?? 700]] as [string, number][])),
    ['ImprovementType', sqlQuote(impType)],
    ['EntityEvent', "'ENTITY_EVENT_BUILD'"],
    ['ShowInPedia', 1],
    ['ShowInTechTree', 1],
    // A water improvement's build action must itself be flagged Water=1.
    ...(isWaterBuild ? ([['Water', 1]] as [string, number][]) : []),
    ...(instant ? ([['Kill', 1]] as [string, number][]) : []),
    ...(imp.ext.prereqTech ? ([['PrereqTech', sqlQuote(imp.ext.prereqTech)]] as [string, string][]) : []),
    // Its gold cost and whether an embarked unit may build it.
    ...(imp.ext.buildGoldCost ? ([['Cost', imp.ext.buildGoldCost]] as [string, number][]) : []),
    ...(imp.ext.buildGoldPerImprovement ? ([['CostIncreasePerImprovement', imp.ext.buildGoldPerImprovement]] as [string, number][]) : []),
    ...(imp.ext.buildWhileEmbarked ? ([['CanBeEmbarked', 1]] as [string, number][]) : []),
  ];
  statements.push('');
  statements.push(
    `-- #) ${instant ? 'Instant build action (as the base Great Person and Work Boat builds: no build time, Kill 1)' : 'Worker build action'} that creates it${imp.ext.prereqTech ? `, unlocked by ${imp.ext.prereqTech}` : ' (available from the start)'}${isWaterBuild ? ' on water tiles' : ''} (Builds + Unit_Builds).`
  );
  statements.push(`INSERT INTO Builds (${cols.map(([c]) => c).join(', ')})\n` + `VALUES (${cols.map(([, v]) => v).join(', ')});`);
  for (const unit of builders) {
    // So does a unit of this mod copied from another of its builders.
    if (viewOfType('Units', unit, views)?.keptRows('Unit_Builds').some((r) => r.BuildType === buildType)) continue;
    statements.push(`INSERT INTO Unit_Builds (UnitType, BuildType) VALUES (${sqlQuote(unit)}, ${sqlQuote(buildType)});`);
  }

  // Give the Worker action an icon, ordering and help so its button renders
  // properly. Use the improvement's own icon atlas when a custom icon was
  // imported, else borrow the icon/order from the source improvement's build
  // action (the same borrow-for-stability trick the row itself uses).
  const buildHelpKey = t.add(txtKey(buildType, 'HELP'), helpTextOf(imp) || `Build ${withArticle(imp.name)}.`);
  const buildSets: Record<string, string | number | boolean | { rawSql: string }> = {
    Help: buildHelpKey,
    OrderPriority: borrow('Builds', 'OrderPriority', 'ImprovementType', imp.row.new),
    // Its keyboard keys and its own place among the buttons, when set.
    ...buildKeyColumns(imp.ext.buildKeys),
  };
  if (imp.assets.icon) {
    buildSets.IconAtlas = atlasName(impType);
    buildSets.IconIndex = 0;
  } else {
    buildSets.IconAtlas = borrow('Builds', 'IconAtlas', 'ImprovementType', imp.row.new);
    buildSets.IconIndex = borrow('Builds', 'IconIndex', 'ImprovementType', imp.row.new);
  }
  statements.push('');
  statements.push("-- 5) Worker action icon, order and help so its button renders (from the custom icon, or borrowed from the source improvement's build).");
  statements.push(updateStatement('Builds', 'Type', buildType, buildSets));

  // What the build does to land cover (forest, jungle, marsh): copy the source
  // improvement's build's rows (their time, production and removal), minus the
  // features it now sits on without removing them. With no row, the cover stays
  // and the improvement sits on it if its other rules allow (CvPlot::canHaveImprovement);
  // a row only blocks the build when it clears the cover and its technology is
  // missing (CvPlayer::IsBuildBlockedByFeature). A build done at once keeps no
  // extra time, as the game's own builds done at once (Great People, the Work
  // Boat) have none. The editor shows the same rows (childTables/builds.ts `kept`).
  statements.push('');
  statements.push(`-- #) Land cover rules of the build (BuildFeatures), copied from ${imp.row.new}'s build${validFeatures.length > 0 ? ', except the features it is built on' : ''}${instant ? ', with no extra time (built at once)' : ''}.`);
  statements.push(
    `INSERT INTO BuildFeatures (BuildType, FeatureType, PrereqTech, Time, Production, Cost, Remove)\n` +
      `  SELECT ${sqlQuote(buildType)}, FeatureType, PrereqTech, ${instant ? 'NULL' : 'Time'}, Production, Cost, Remove FROM BuildFeatures\n` +
      `  WHERE BuildType = (SELECT Type FROM Builds WHERE ImprovementType = ${sqlQuote(imp.row.new)} ORDER BY Kill DESC LIMIT 1)` +
      (validFeatures.length > 0 ? `\n  AND FeatureType NOT IN (${validFeatures.map(sqlQuote).join(', ')})` : '') +
      ';'
  );
  if (builders.length === 0) {
    ctx.warnings.push({
      severity: 'warning',
      componentId: imp.id,
      field: 'ext.builderUnits',
      message: `${messageHead(imp.name)}no unit can build it. Under “Built by”, add at least one, usually the Worker.`,
    });
  }
  // "No valid terrains" is reported once, by validation (validateImprovement),
  // which every analysis and build runs; a second copy here repeated it.

  // Child rows this improvement adds or removes (ItemEditBase.lists), after every other row is in place.
  // Its own lists by ImprovementType; its build's lists (BuildFeatures, Build_TechTimeChanges) by BuildType, after the copy above.
  const parents: Record<string, string> = { ImprovementType: impType, BuildType: buildType };
  const childRows = childRowsSql(imp, parents, imp.row.new, itemWordsWriter(t, (spec) => parents[spec.parent]), { project: ctx.project, prefix: ctx.prefix });
  statements.push(...childRows.statements);
  // "Also on hills" writes the hills row too: both base improvements that set HillsMakesValid (Mine, Terrace Farm)
  // also list TERRAIN_HILL, so a Mine copy with no other terrain is placed exactly as the Mine is.
  if (onHills && !terrains.includes(HILL_TERRAIN)) {
    statements.push('', '-- "Also on hills": the hills terrain row, as the Mine and Terrace Farm have (Improvement_ValidTerrains).');
    statements.push(`INSERT INTO Improvement_ValidTerrains (ImprovementType, TerrainType) VALUES (${sqlQuote(impType)}, ${sqlQuote(HILL_TERRAIN)});`);
  }
  const ownYields = (imp.lists?.Improvement_Yields?.added?.length ?? 0) > 0;

  const base = theNameOf(ctx, imp.row.new);
  const named = (types: string[]) => andList(types.map((x) => nameOf(ctx, x)));
  pushExplain(ctx, {
    title: `Improvement: ${imp.name}`,
    details: [
      `Based on ${base}: it uses its 3D look and map icon${ctx.project.assets.some((a) => a.id === imp.assets.icon) ? '' : ', so it needs no pictures of its own'}.`,
      whoCanBuildWords(ctx, imp.ext.availability),
      // Its terrains, features, yields and yields after a technology are lists (format 8), worded with its other lists below.
      ...(terrains.length > 0 ? [] : ['No terrain chosen yet.']),
      ...(hillsSet ? [`${columnLabel('Improvements', 'HillsMakesValid')}: ${onHills ? 'yes, it can be built on hills' : 'no, it cannot be built on hills'}.`] : []),
      ...(resourceTypes.length > 0 ? [`Lets the city use ${named(resourceTypes)}.`] : []),
      ...(ownYields ? [] : ['No tile yields set.']),
      ...(resourceYields.length > 0
        ? [`Gives ${resourceYields.map((r) => `${describeYield(r.yieldType, r.amount)} on ${nameOf(ctx, r.resourceType)}`).join(', ')}.`]
        : []),
      `Built by ${builders.length > 0 ? andList(builders.map((u) => theNameOf(ctx, u))) : 'no unit yet'}${imp.ext.prereqTech ? ` once ${nameOf(ctx, imp.ext.prereqTech)} is researched` : ''}.`,
      instant
        ? `Made at once, the way ${isWaterBuild ? 'Fishing Boats are' : 'an Academy is'}: the unit that makes it is used up${greatPersonBuilt ? ', as with a Great Person' : ''}.`
        : `On Standard speed it takes ${plural(workerTurns(imp.ext.buildTime ?? 700), 'turn', 'turns')} to build.`,
      ...childRows.details,
    ],
    technical: [
      `Names in the game: ${impType} (improvement), ${buildType} (build action).`,
      `File: SQL/Improvement_${file}.sql, which copies ${imp.row.new} when the game loads.`,
      instant ? 'Builds: no build time, Kill = 1' + (greatPersonBuilt ? '; Improvements.CreatedByGreatPerson = 1.' : '.') : `Builds.Time = ${imp.ext.buildTime ?? 700}.`,
      writesToWords([...new Set(['Improvements', 'Builds', 'Unit_Builds', 'BuildFeatures', ...(resourceTypes.length > 0 ? ['Improvement_ResourceTypes'] : []), ...(resourceYields.length > 0 ? ['Improvement_ResourceType_Yields'] : []), ...(onHills ? ['Improvement_ValidTerrains'] : []), ...editedListTables(imp)])], `${hillsSet ? '; column HillsMakesValid' : ''}`),
    ],
  });

  return [
    {
      path: `SQL/Improvement_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\nNew improvement "${imp.name}" (${impType}), based on ${imp.row.new}.`,
        statements,
      }),
    },
  ];
}

/** The build key columns a new improvement sets (`ext.buildKeys`), as written: a key name, 1 for a held key, whole numbers. */
function buildKeyColumns(keys: Readonly<Record<string, string | number | boolean | null>> | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const column of [...KEY_COLUMN_NAMES, 'OrderPriority']) {
    const v = keys?.[column];
    if (v === undefined || v === null || v === '' || v === false) continue;
    out[column] = v === true ? 1 : v;
  }
  return out;
}
