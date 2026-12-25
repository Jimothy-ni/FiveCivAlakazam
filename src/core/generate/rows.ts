/** Cloning a class row from the source row's class: a small SQL helper the building and unit generators share. */

import { sqlColumn, sqlLiteral } from '../emit/ops';

/**
 * Clone a class row (BuildingClasses / UnitClasses) from the class of the
 * source row, so every column — instance limits included — is copied without
 * naming it, then give it the new identity. `sourceClass` is a SQL expression
 * (a subselect reading the source row's class). A no-op if the source has none.
 */
export function cloneClassStatements(opts: { table: string; sourceClass: string; sets: Record<string, string | number | null> }): string[] {
  const tmp = `${opts.table}_5CAM_Clone`;
  const sets = [
    `ID = (SELECT MAX(ID) + 1 FROM ${opts.table})`,
    ...Object.entries(opts.sets).map(([c, v]) => `${sqlColumn(c)} = ${sqlLiteral(v)}`),
  ];
  return [
    `DROP TABLE IF EXISTS ${tmp};`,
    `CREATE TABLE ${tmp} AS SELECT * FROM ${opts.table} WHERE Type = ${opts.sourceClass};`,
    `UPDATE ${tmp} SET ${sets.join(', ')};`,
    `INSERT INTO ${opts.table} SELECT * FROM ${tmp};`,
    `DROP TABLE ${tmp};`,
  ];
}
