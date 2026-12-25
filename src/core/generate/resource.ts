/**
 * Resource generator.
 *
 * A map resource cloned via SQL from an existing one, so it inherits that
 * resource's art, natural map-placement rules and the improvement that works
 * it. The user's class, happiness and tile yields are then layered on (yields
 * replace the cloned ones per yield).
 */

import { possessive } from '../format';
import type { ResourceComponent } from '../types';
import { componentTypeName, toFileFragment, txtKey } from '../ids';
import { writableExtraColumns } from '../schema/managedColumns';
import { resourceArtSet } from '../schema/derivedColumns';
import { cloneChildRowsStatements, cloneRowStatements, renderSqlScript } from '../emit/sql';
import { copiedChildTables } from '../schema/cloneCoverage';

import { resourceKindColumns } from '../itemView';
import { columnLabel } from '../schema/tableFields';
import { ownNumber, ownText } from '../ownColumns';
import { addItemName, addPortraitIcon, emptyCopiesNote, FIVE_CAM_STAMP, markWorded, nameOf, pushExplain, type Ctx, type GeneratedTextFile, viewsOfCtx, writesToWords } from './shared';
import { childRowsSql, itemWordsWriter, editedListTables, keptEffectsLine } from './childRows';
import { helpTextOf, textOf } from '../types';
import { itemView } from '../itemView';
import { SCRIPT_WORDS } from '../schema/ruleWords';
import { SCATTER_LABEL } from '../schema/resourcePlacement';
import { childTableSpec } from '../schema/childTables';
import { scatterOf } from '../resourceScatter';
import { scatterScript } from './resourceScatter';

// Which Resource_* child tables the clone copies (tile yields, flavours, the
// improvement that works it, and natural map-placement validity) is declared
// once in the clone-coverage catalogue (src/core/schema/cloneCoverage).

/** The kinds of resource a tile holds an amount of. */
const STRATEGIC_CLASSES = new Set(['RESOURCECLASS_RUSH', 'RESOURCECLASS_MODERN']);

export function generateResource(ctx: Ctx, res: ResourceComponent): GeneratedTextFile[] {
  const file = toFileFragment(res);
  const resType = componentTypeName('resource', res, ctx.prefix);
  const t = ctx.text;

  const nameKey = addItemName(ctx, res, txtKey(resType));
  const helpKey = t.add(txtKey(resType, 'HELP'), helpTextOf(res) || res.name);
  const pediaKey = t.add(txtKey(resType, 'PEDIA'), textOf(res, 'Civilopedia') || helpTextOf(res) || res.name);

  const overrides: Record<string, string | number | boolean | null> = {
    Type: resType,
    Description: nameKey,
    Civilopedia: pediaKey,
    Help: helpKey,
  };
  // Its kind also writes the kind's ResourceUsage (bonus 0, strategic 1, luxury 2, as every base row has it: the
  // usage, not the kind, makes a resource count as strategic or give luxury happiness) and, with no happiness of its
  // own, the kind's: a luxury gives 4 like every base luxury (all-DLC export: 4 on all 26); anything else none, so a
  // bonus resource copied from a luxury does not keep its happiness. Its own boxes (its kind, happiness and every
  // other column it sets) are written after, and win; the columns the app writes itself are left out (an older
  // project may hold one; validation says so).
  Object.assign(overrides, resourceKindColumns(res) ?? {});
  const own = writableExtraColumns('Resources', res.columns);
  Object.assign(overrides, own);
  // A map model of the game's brings its other three models (CvDllResourceInfo.h 35-38), as that resource has them.
  const art = resourceArtSet(own.ArtDefineTag);
  if (art) Object.assign(overrides, art);
  const kind = ownText(res, 'ResourceClassType');
  const happiness = ownNumber(res, 'Happiness');
  // Said on its "Kind" line below.
  markWorded(ctx, 'Resources', ['ResourceClassType', 'Happiness']);
  if (res.assets.icon) {
    addPortraitIcon(ctx, { type: resType, name: `Resource${file}`, assetId: res.assets.icon, overrides });
  }

  const statements: string[] = [];
  statements.push(`-- #) Clone ${res.row.new} for its art and the rest of its row, under this mod's own name.`);
  statements.push(
    ...cloneRowStatements({ table: 'Resources', keyColumn: 'Type', sourceType: res.row.new, overrides, bumpIdColumn: 'ID' })
  );
  statements.push('');
  const { copied: resourceChildTables, skipped: skippedChildTables } = copiedChildTables('resource', res.row.noCopiedEffects);
  statements.push(
    skippedChildTables.length > 0
      ? `-- #) Clone its AI flavours only: this resource starts with none of ${res.row.new}'s effects.`
      : '-- #) Clone its yields, flavors, and the improvement that works it.'
  );
  statements.push(...emptyCopiesNote(res.row.new, resourceChildTables.length));
  for (const child of resourceChildTables) {
    statements.push(
      ...cloneChildRowsStatements({ table: child.table, parentColumn: child.parentColumn, sourceType: res.row.new, newType: resType })
    );
  }

  // Child rows this resource adds or removes (ItemEditBase.lists), after every other row is in place.
  const childRows = childRowsSql(res, resType, res.row.new, itemWordsWriter(t, resType), { project: ctx.project, prefix: ctx.prefix });
  statements.push(...childRows.statements);

  const perCivilization = scatterOf(res);
  // As the editor shows “Amount per tile”: for a strategic resource, or once it has amounts of its own. A luxury based on
  // Iron would else hold 6 to a tile, where the game's map scripts give a luxury 1.
  const quantities = res.lists?.Resource_QuantityTypes;
  const amounts =
    STRATEGIC_CLASSES.has(String(itemView(res, viewsOfCtx(ctx)).get('ResourceClassType'))) || (quantities?.added?.length ?? 0) + (quantities?.removed?.length ?? 0) > 0;
  const script = perCivilization === undefined ? undefined : scatterScript(ctx.project, { type: resType, perCivilization, amounts });

  const base = nameOf(ctx, res.row.new);
  pushExplain(ctx, {
    title: `Resource: ${res.name}`,
    details: [
      `Based on ${base}: it uses its look on the map${ctx.project.assets.some((a) => a.id === res.assets.icon) ? '' : ', so it needs no pictures of its own'}.${script ? '' : ` The random map scripts never place a resource a mod adds; ready-made maps with random resources (such as Earth) do. Elsewhere players get it only if it is scattered over the map, or through a building, an ability, a starting amount or city-states.`}`,
      ...(script ? [`${SCATTER_LABEL}: about ${perCivilization} ${perCivilization === 1 ? 'tile' : 'tiles'} of it for each civilization in the game${amounts ? `, each holding one of the amounts in “${childTableSpec('Resource_QuantityTypes')?.label}”` : ''}. A small script does this once, when a new game starts. ${SCRIPT_WORDS.multiplayer}`] : []),
      // Its kind and happiness, each led by its box's words (columnWords).
      `${columnLabel('Resources', 'ResourceClassType')}: ${kind ? nameOf(ctx, kind) : `the same as ${base}`}${happiness !== undefined ? `; ${columnLabel('Resources', 'Happiness').toLowerCase()}: ${happiness}` : ''}.`,
      // Its lists' changes (tile yields, …) are worded with its other lists below; what they leave of its base's here.
      ...keptEffectsLine(res, itemView(res, viewsOfCtx(ctx)), base),
      ...(skippedChildTables.length > 0 ? [`Starts without ${possessive(base)} extra effects (its yields, bonuses and other lists); its basic values, such as its happiness, are still copied.`] : []),
      ...childRows.details,
    ],
    technical: [
      `Name in the game: ${resType}.`,
      `File: SQL/Resource_${file}.sql, which copies ${res.row.new} when the game loads.`,
      ...(script ? [`InGameUIAddin — ${script.path}`] : []),
      writesToWords([...new Set(['Resources', ...resourceChildTables.map((c) => c.table), ...editedListTables(res)])]),
    ],
  });

  return [
    {
      path: `SQL/Resource_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\nNew resource "${res.name}" (${resType}), based on ${res.row.new}.`,
        statements,
      }),
    },
    ...(script ? [script] : []),
  ];
}
