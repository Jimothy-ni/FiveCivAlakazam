/**
 * Unit generator.
 *
 * A new unit is cloned via SQL from an existing one at activation time, so its
 * base stats, AI behaviour, 3D art and sounds always match the player's game
 * version. The user's stat changes and identity are applied on top, and the
 * unit is registered either as a civ's unique replacement or as its own class.
 */

import type { UnitComponent } from '../types';
import { atlasName, componentTypeName, toFileFragment, txtKey } from '../ids';
import { writableExtraColumns } from '../schema/managedColumns';
import { possessive, messageHead } from '../format';
import { unitSelectionSql } from './audio';
import { cloneChildRowsStatements, cloneRowStatements, renderSqlScript, sqlQuote, updateStatement } from '../emit/sql';
import { copiedChildTables } from '../schema/cloneCoverage';
import { cloneClassStatements } from './rows';
import { ATLAS_SIZES } from '../schema/civ5data';
import { DB_UNIT_ART_WITH_ICON } from '../schema/civ5db.generated';
import { addIconAtlas, addItemName, addPortraitIcon, emptyCopiesNote, FIVE_CAM_STAMP, ownArtDefineStatements, ownValuesLine, pushExplain, startingValue, resolveCivType, theNameOf, viewsOfCtx, whoCanBuildWords, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { itemView } from '../itemView';
import { defaultUnitForBase } from '../uniqueReplacement';
import { childRowsSql, itemWordsWriter, editedListTables, keptEffectsLine } from './childRows';
import { assetKey, helpTextOf, textOf } from '../types';
import { TOOLTIP_LINE_BREAK } from '../schema/fieldLabels';

// Which Unit_* child tables the clone copies is declared once in the
// clone-coverage catalogue (src/core/schema/cloneCoverage), so the audit file's
// list of them can't drift from what this generator actually emits.

export function generateUnit(ctx: Ctx, unit: UnitComponent): GeneratedTextFile[] {
  const file = toFileFragment(unit);
  const unitType = componentTypeName('unit', unit, ctx.prefix);
  const t = ctx.text;

  const nameKey = addItemName(ctx, unit, txtKey(unitType));
  const helpKey = t.add(txtKey(unitType, 'HELP'), helpTextOf(unit) || unit.name);
  const strategyKey = t.add(txtKey(unitType, 'STRATEGY'), textOf(unit, 'Strategy') || helpTextOf(unit) || unit.name);
  const pediaKey = t.add(txtKey(unitType, 'PEDIA'), textOf(unit, 'Civilopedia') || helpTextOf(unit) || unit.name);
  // An extra line at the end of its tooltip (InfoTooltipInclude.lua 89-93), which the game appends raw, so it
  // is written after a line break (TOOLTIP_LINE_BREAK); none keeps the base's.
  const requirements = textOf(unit, 'Requirements').trim();

  // Its own boxes (its strength, moves, cost, technologies and every other column it sets), with the copy; the columns
  // the app writes itself are left out (an older project may hold one; validation says so).
  const own = writableExtraColumns('Units', unit.columns);
  const overrides: Record<string, string | number | boolean | null> = {
    Type: unitType,
    Description: nameKey,
    Help: helpKey,
    Strategy: strategyKey,
    ...(requirements ? { Requirements: t.add(txtKey(unitType, 'REQUIREMENTS'), TOOLTIP_LINE_BREAK + requirements, { words: requirements, before: TOOLTIP_LINE_BREAK }) } : {}),
    Civilopedia: pediaKey,
    ...own,
  };

  if (unit.assets.icon) {
    addPortraitIcon(ctx, { type: unitType, name: `Unit${file}`, assetId: unit.assets.icon, overrides });
  }
  // Its map flag: its own symbol, or one made from its icon.
  const flagPlace = unit.assets.flag ? 'flag' : 'icon';
  const flagSource = unit.assets[flagPlace];
  if (flagSource) {
    const flagAtlas = atlasName(unitType, 'FLAG');
    addIconAtlas(ctx, { atlas: flagAtlas, sizes: ATLAS_SIZES.unitFlag, name: `Unit${file}__Flag`, source: { kind: 'deriveWhite', assetId: flagSource }, field: assetKey(flagPlace) });
    overrides.UnitFlagAtlas = flagAtlas;
    overrides.UnitFlagIconOffset = 0;
  }

  // The Caravan's, a Great Writer's, a late Worker's: ownArtDefineStatements copies the look, only then.
  const look = String(unit.columns.UnitArtInfo ?? startingValue(ctx, unit, 'UnitArtInfo') ?? '');
  const lookHasIcon = DB_UNIT_ART_WITH_ICON.includes(look);
  const statements: string[] = [];
  statements.push(`-- #) Clone ${unit.row.new} with this mod's identity and stat changes.`);
  statements.push(
    ...cloneRowStatements({ table: 'Units', keyColumn: 'Type', sourceType: unit.row.new, overrides, bumpIdColumn: 'ID' })
  );
  // Its icon in its art definitions too, when the base's carry one (G354); any other unit keeps the base's look by name.
  if (unit.assets.icon && lookHasIcon) statements.push(...ownArtDefineStatements(unitType, atlasName(unitType)));
  statements.push('');
  // With "Start with no copied effects" on, only the AI and plumbing tables (sounds, AI roles, flavours) are copied.
  const { copied: unitChildTables, skipped: skippedChildTables } = copiedChildTables('unit', unit.row.noCopiedEffects);
  statements.push(
    skippedChildTables.length > 0
      ? `-- #) Clone AI roles, flavours and sounds only: this unit starts with none of ${unit.row.new}'s effects.`
      : `-- #) Copy the lists of ${unit.row.new}: roles for computer players, promotions, what it upgrades to, resources, builds, and the rest.`
  );
  statements.push(...emptyCopiesNote(unit.row.new, unitChildTables.length));
  for (const child of unitChildTables) {
    statements.push(
      ...cloneChildRowsStatements({ table: child.table, parentColumn: child.parentColumn, sourceType: unit.row.new, newType: unitType })
    );
  }

  const availability = unit.ext.availability;
  const exclusive = availability.mode === 'exclusive';
  const unlimited = exclusive && availability.trainingLimit === 'unlimited';
  if (availability.mode !== 'unique') {
    const classType = componentTypeName('unitClass', unit, ctx.prefix);
    statements.push('');
    statements.push(exclusive
      ? `-- #) Give it a separate class with no public default and ${unlimited ? 'no training limit' : 'a limit of one per player'}.`
      : `-- #) Give it its own unit class so every civilization can build it alongside the original, copied from ${unit.row.new}'s so instance limits (a spaceship part's) carry over.`
    );
    statements.push(
      ...cloneClassStatements({
        table: 'UnitClasses',
        sourceClass: `(SELECT Class FROM Units WHERE Type = ${sqlQuote(unit.row.new)})`,
        sets: {
          Type: classType, Description: nameKey, DefaultUnit: exclusive ? null : unitType,
          ...(exclusive ? { MaxGlobalInstances: -1, MaxTeamInstances: -1, MaxPlayerInstances: unlimited ? -1 : 1 } : {}),
        },
      })
    );
    statements.push(updateStatement('Units', 'Type', unitType, { Class: classType }));
  }

  if (availability.mode === 'unique' || exclusive) {
    const civType = resolveCivType(ctx, availability.civilizationComponentId);
    if (civType) {
      statements.push('');
      statements.push(exclusive ? `-- #) Make the new class available only to ${civType}.` : `-- #) Register as the unique replacement for ${unit.row.new}'s unit class for ${civType}.`);
      statements.push(
        `INSERT INTO Civilization_UnitClassOverrides (CivilizationType, UnitClassType, UnitType)\n` +
          `SELECT ${sqlQuote(civType)}, Class, ${sqlQuote(unitType)} FROM Units WHERE Type = ${sqlQuote(unitType)};`
      );
    } else {
      ctx.warnings.push({
        severity: 'warning',
        componentId: unit.id,
        field: 'ext.availability',
        message: `${messageHead(unit.name)}only one civilization may build this unit, but none is chosen yet. Under “Who can build it?”, choose the civilization or Everyone.`,
      });
    }
  }

  // Child rows this unit adds or removes (ItemEditBase.lists), after every other row is in place.
  // A list's words (each unit's name) are written as game text, as the game's own rows hold keys.
  const childRows = childRowsSql(unit, unitType, unit.row.new, itemWordsWriter(t, unitType), { project: ctx.project, prefix: ctx.prefix });
  statements.push(...childRows.statements);
  // Its own selection sounds, after its copied and listed rows.
  statements.push(...unitSelectionSql(ctx, unit, unitType));

  const base = theNameOf(ctx, unit.row.new);
  // Its own boxes, each from the value it copies (its base, with this mod's changes to it) to the new one,
  // as the editor's Keep and the SQL have it.
  const ownLine = ownValuesLine(
    ctx,
    Object.entries(own).map(([column, value]) => ({ table: 'Units', column, base: startingValue(ctx, unit, column), value, none: value === null }))
  );
  // The unit a unique one replaces: the class's ordinary unit (the Swordsman for a Legion).
  const replaced = theNameOf(ctx, defaultUnitForBase(unit.row.new));
  // A look of its own (a game unit's, picked, or a model file) is not its base's.
  const ownLook = !!unit.columns.UnitArtInfo || !!ctx.pack?.jobs.some((j) => j.file.purpose === 'model' && j.file.target === unit.id);
  pushExplain(ctx, {
    title: `Unit: ${unit.name}`,
    details: [
      `Based on ${base}: it starts with its strength, moves, cost${ownLook ? '' : ', 3D look'} and how computer players use it, as the player’s version of the game has them.`,
      whoCanBuildWords(ctx, unit.ext.availability, replaced),
      unit.assets.icon
        ? `Your icon becomes its picture${unit.assets.flag ? '; its flag on the map has the symbol you gave it' : ' and, made white, its flag on the map'}.${lookHasIcon ? ' Its look carries an icon of its own in the game, so it gets its own copy of that look with your icon.' : ''}`
        : unit.assets.flag ? `Its flag on the map has the symbol you gave it. No icon imported yet: it uses the icon of ${base}.` : `No icon imported yet: it uses the icon and flag of ${base}.`,
      ...(ownLine ? [ownLine] : []),
      ...keptEffectsLine(unit, itemView(unit, viewsOfCtx(ctx)), base),
      ...(skippedChildTables.length > 0 ? [`Starts without ${possessive(base)} extra effects (its yields, bonuses and other lists); its basic values, such as cost and strength, are still copied.`] : []),
      ...childRows.details,
    ],
    technical: [
      `Name in the game: ${unitType}.`,
      `File: SQL/Unit_${file}.sql, which copies ${unit.row.new} when the game loads.`,
      writesToWords([...new Set(['Units', ...unitChildTables.map((c) => c.table), ...(availability.mode === 'unique' ? [] : ['UnitClasses']), ...(availability.mode === 'everyone' ? [] : ['Civilization_UnitClassOverrides']), ...editedListTables(unit)])]),
    ],
  });

  return [
    {
      path: `SQL/Unit_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\nNew unit "${unit.name}" (${unitType}), based on ${unit.row.new}.`,
        statements,
      }),
    },
  ];
}
