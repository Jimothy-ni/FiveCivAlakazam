/**
 * Era generator.
 *
 * A new era cloned via SQL from an existing one's pacing/cost profile, appended
 * after the Future Era (the game orders eras by database row order, so existing
 * eras are never reordered). Technologies assigned to it give it content.
 */

import type { EraComponent } from '../types';
import { textOf } from '../types';
import { componentTypeName, toFileFragment, txtKey } from '../ids';
import { writableExtraColumns } from '../schema/managedColumns';
import { cloneChildRowsStatements, cloneRowStatements, renderSqlScript } from '../emit/sql';
import { cloneChildTables } from '../schema/cloneCoverage';
import { FIVE_CAM_STAMP, nameOf, pushExplain, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { childRowsSql, itemWordsWriter } from './childRows';

export function generateEra(ctx: Ctx, era: EraComponent): GeneratedTextFile[] {
  const eraType = componentTypeName('era', era, ctx.prefix);
  const file = toFileFragment(era);
  const nameKey = ctx.text.add(txtKey(eraType), era.name);

  // The era's other text columns point at the source era's keys too; give them
  // this era's name so no screen shows the source era's.
  const overrides: Record<string, string | number | boolean | null> = {
    Type: eraType,
    Description: nameKey,
    // Its short name, as the Culture Overview's Great Works name the era (CvCultureClasses.cpp 262-270).
    ShortDescription: ctx.text.add(txtKey(eraType, 'SHORT'), textOf(era, 'ShortDescription').trim() || era.name),
    Abbreviation: ctx.text.add(txtKey(eraType, 'ABBREV'), era.name),
    Strategy: ctx.text.add(txtKey(eraType, 'STRATEGY'), era.name),
  };
  // Its own boxes: its research cost (ResearchPercent, the era's own value, not relative to the source: 100 is a real
  // choice, the Classical era's is 67) and every other column it sets. Columns the app writes itself are left out (an
  // older project may hold one; validation says so).
  Object.assign(overrides, writableExtraColumns('Eras', era.columns));

  const statements = [
    `-- Clone the pacing/cost profile of ${era.row.new} into a new era appended after the Future Era.`,
    ...cloneRowStatements({ table: 'Eras', keyColumn: 'Type', sourceType: era.row.new, overrides, bumpIdColumn: 'ID' }),
    '',
    `-- Clone ${era.row.new}'s music, new-era voice-over and city soundscapes, so the new era is not silent.`,
    ...cloneChildTables('era').flatMap((child) =>
      cloneChildRowsStatements({ table: child.table, parentColumn: child.parentColumn, sourceType: era.row.new, newType: eraType })
    ),
  ];

  // Child rows this era adds or removes (ItemEditBase.lists), after every other row is in place.
  const childRows = childRowsSql(era, eraType, era.row.new, itemWordsWriter(ctx.text, eraType), { project: ctx.project, prefix: ctx.prefix });
  statements.push(...childRows.statements);

  pushExplain(ctx, {
    title: `Era: ${era.name}`,
    details: [
      `A new era based on the ${nameOf(ctx, era.row.new)} era, with its music and sounds. It comes after the Information era. A new era can only go at the end.`,
      'Its technologies give it content: players reach it by researching one of them.',
      ...childRows.details,
    ],
    technical: [
      `Name in the game: ${eraType}.`,
      `File: SQL/Era_${file}.sql, which copies ${era.row.new} when the game loads.`,
      writesToWords(['Eras', ...cloneChildTables('era').map((c) => c.table)]),
    ],
  });

  return [
    {
      path: `SQL/Era_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\nNew era "${era.name}" (${eraType}), based on ${era.row.new}.`,
        statements,
      }),
    },
  ];
}
