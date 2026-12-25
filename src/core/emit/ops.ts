/**
 * Structured SQL operation model.
 *
 * Generators describe *what* they want to change as small, typed operations
 * instead of assembling SQL strings by hand; {@link renderOp}/{@link renderOps}
 * turn those into the exact SQL text Civ V runs. Modelling the handful of
 * patterns the app actually uses (clone a row, clone child rows, update, insert,
 * delete, a delete-then-insert upsert) — rather than all of SQL — keeps the
 * operations easy to check,
 * reorder and compare.
 *
 * Idempotency is explicit in the op kinds themselves: cloneRow/cloneChildRows
 * copy from a source (a no-op when it is missing), updateRow edits in place,
 * insertRow is a plain insert, and {@link upsertRow} pairs a deleteWhere with an
 * insertRow so re-running replaces rather than duplicates.
 */

export function sqlQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function sqlLiteral(value: string | number | boolean | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  return sqlQuote(value);
}

/** A column value: a literal, or a raw SQL fragment such as a borrow subselect. */
export type SqlValue = string | number | boolean | null | { rawSql: string };

function renderValue(value: SqlValue): string {
  return value !== null && typeof value === 'object' ? value.rawSql : sqlLiteral(value);
}

/**
 * One database change. Idempotency (how it behaves if the update re-runs) is a
 * property of the kind: cloneRow/cloneChildRows copy from a source (a no-op when
 * absent), updateRow edits in place, insertRow is a plain insert, deleteWhere is
 * the clearing half of an {@link upsertRow}. `raw` is an unanalysed fragment for
 * the rare statement the model doesn't cover (e.g. an INSERT…SELECT).
 */
export type SqlOp =
  | { kind: 'cloneRow'; table: string; keyColumn: string; sourceType: string; overrides: Record<string, string | number | boolean | null>; bumpIdColumn?: string }
  | { kind: 'cloneChildRows'; table: string; parentColumn: string; sourceType: string; newType: string }
  | { kind: 'updateRow'; where?: Record<string, SqlValue>; table: string; keyColumn: string; keyValue: string; set: Record<string, SqlValue> }
  | { kind: 'insertRow'; table: string; values: Record<string, SqlValue> }
  | { kind: 'deleteWhere'; table: string; where: Record<string, SqlValue>; nullIsZero?: readonly string[] }
  | { kind: 'updateWhere'; table: string; set: Record<string, SqlValue>; where: Record<string, SqlValue>; nullIsZero?: readonly string[] }
  | { kind: 'raw'; sql: string };

/**
 * The conditions of a WHERE, joined by AND. A null value matches a missing value (`IS NULL`: `= NULL` matches no row
 * in SQLite); a column in `nullIsZero` matches a missing value as 0, as the game reads it (a theming bonus's "whose
 * works").
 */
function whereSql(where: Record<string, SqlValue>, nullIsZero?: readonly string[]): string {
  return Object.entries(where)
    .map(([col, val]) => (val === null ? `${sqlColumn(col)} IS NULL` : `${nullIsZero?.includes(col) ? `IFNULL(${sqlColumn(col)}, 0)` : sqlColumn(col)} = ${renderValue(val)}`))
    .join(' AND ');
}

/**
 * SQLite's keywords that are also column names in the game's database (GameOptions.Default, PostDefines.Table and
 * .Key, …): such a column is written in double quotes, as the game's own code writes it (`Select "Default" from
 * GameOptions`, CvPreGame.cpp 984), or the statement fails ("near \"Default\": syntax error") and SQLite skips the
 * rest of the file. Every other column is written as it is, so no existing file changes.
 */
const SQL_KEYWORDS = new Set([
  'ABORT', 'ACTION', 'ADD', 'AFTER', 'ALL', 'ALTER', 'ANALYZE', 'AND', 'AS', 'ASC', 'ATTACH', 'AUTOINCREMENT', 'BEFORE', 'BEGIN', 'BETWEEN', 'BY',
  'CASCADE', 'CASE', 'CAST', 'CHECK', 'COLLATE', 'COLUMN', 'COMMIT', 'CONFLICT', 'CONSTRAINT', 'CREATE', 'CROSS', 'CURRENT_DATE', 'CURRENT_TIME',
  'CURRENT_TIMESTAMP', 'DATABASE', 'DEFAULT', 'DEFERRABLE', 'DEFERRED', 'DELETE', 'DESC', 'DETACH', 'DISTINCT', 'DROP', 'EACH', 'ELSE', 'END',
  'ESCAPE', 'EXCEPT', 'EXCLUSIVE', 'EXISTS', 'EXPLAIN', 'FAIL', 'FOR', 'FOREIGN', 'FROM', 'FULL', 'GLOB', 'GROUP', 'HAVING', 'IF', 'IGNORE',
  'IMMEDIATE', 'IN', 'INDEX', 'INDEXED', 'INITIALLY', 'INNER', 'INSERT', 'INSTEAD', 'INTERSECT', 'INTO', 'IS', 'ISNULL', 'JOIN', 'KEY', 'LEFT',
  'LIKE', 'LIMIT', 'MATCH', 'NATURAL', 'NO', 'NOT', 'NOTNULL', 'NULL', 'OF', 'OFFSET', 'ON', 'OR', 'ORDER', 'OUTER', 'PLAN', 'PRAGMA', 'PRIMARY',
  'QUERY', 'RAISE', 'RECURSIVE', 'REFERENCES', 'REGEXP', 'REINDEX', 'RELEASE', 'RENAME', 'REPLACE', 'RESTRICT', 'RIGHT', 'ROLLBACK', 'ROW',
  'SAVEPOINT', 'SELECT', 'SET', 'TABLE', 'TEMP', 'TEMPORARY', 'THEN', 'TO', 'TRANSACTION', 'TRIGGER', 'UNION', 'UNIQUE', 'UPDATE', 'USING',
  'VACUUM', 'VALUES', 'VIEW', 'VIRTUAL', 'WHEN', 'WHERE', 'WITH', 'WITHOUT',
]);

/** A column (or table) name as SQL: in double quotes when it is one of SQLite's keywords, else as it is (another mod's table may be named like one). */
export function sqlColumn(name: string): string {
  return SQL_KEYWORDS.has(name.toUpperCase()) ? `"${name}"` : name;
}

/** Render one operation to one or more SQL statement lines. */
export function renderOp(op: SqlOp): string[] {
  switch (op.kind) {
    case 'cloneRow': {
      const tmp = `${op.table}_5CAM_Clone`;
      const sets: string[] = [];
      if (op.bumpIdColumn) sets.push(`${sqlColumn(op.bumpIdColumn)} = (SELECT MAX(${sqlColumn(op.bumpIdColumn)}) + 1 FROM ${sqlColumn(op.table)})`);
      for (const [col, val] of Object.entries(op.overrides)) sets.push(`${sqlColumn(col)} = ${sqlLiteral(val)}`);
      return [
        // Guard against a staging table left behind by an earlier script that
        // aborted before its DROP, which would make this CREATE fail.
        `DROP TABLE IF EXISTS ${tmp};`,
        `CREATE TABLE ${tmp} AS SELECT * FROM ${sqlColumn(op.table)} WHERE ${sqlColumn(op.keyColumn)} = ${sqlQuote(op.sourceType)};`,
        `UPDATE ${tmp} SET ${sets.join(', ')};`,
        `INSERT INTO ${sqlColumn(op.table)} SELECT * FROM ${tmp};`,
        `DROP TABLE ${tmp};`,
      ];
    }
    case 'cloneChildRows': {
      const tmp = `${op.table}_5CAM_Clone`;
      return [
        `DROP TABLE IF EXISTS ${tmp};`,
        `CREATE TABLE ${tmp} AS SELECT * FROM ${sqlColumn(op.table)} WHERE ${sqlColumn(op.parentColumn)} = ${sqlQuote(op.sourceType)};`,
        `UPDATE ${tmp} SET ${sqlColumn(op.parentColumn)} = ${sqlQuote(op.newType)};`,
        `INSERT INTO ${sqlColumn(op.table)} SELECT * FROM ${tmp};`,
        `DROP TABLE ${tmp};`,
      ];
    }
    case 'updateRow': {
      const parts = Object.entries(op.set).map(([col, val]) => `${sqlColumn(col)} = ${renderValue(val)}`);
      const extra = op.where && Object.keys(op.where).length ? ` AND ${whereSql(op.where)}` : '';
      return [`UPDATE ${sqlColumn(op.table)} SET ${parts.join(', ')} WHERE ${sqlColumn(op.keyColumn)} = ${sqlQuote(op.keyValue)}${extra};`];
    }
    case 'insertRow': {
      const cols = Object.keys(op.values);
      // A row of starting values alone: `() VALUES ()` is no SQL ("near \")\": syntax error").
      if (cols.length === 0) return [`INSERT INTO ${sqlColumn(op.table)} DEFAULT VALUES;`];
      const vals = cols.map((c) => renderValue(op.values[c]!));
      return [`INSERT INTO ${sqlColumn(op.table)} (${cols.map(sqlColumn).join(', ')}) VALUES (${vals.join(', ')});`];
    }
    case 'deleteWhere':
      return [`DELETE FROM ${sqlColumn(op.table)} WHERE ${whereSql(op.where, op.nullIsZero)};`];
    case 'updateWhere': {
      const parts = Object.entries(op.set).map(([col, val]) => `${sqlColumn(col)} = ${renderValue(val)}`);
      return [`UPDATE ${sqlColumn(op.table)} SET ${parts.join(', ')} WHERE ${whereSql(op.where, op.nullIsZero)};`];
    }
    case 'raw':
      return [op.sql];
  }
}

/** Render a sequence of operations to flat SQL statement lines. */
export function renderOps(ops: SqlOp[]): string[] {
  return ops.flatMap(renderOp);
}

/**
 * A delete-then-insert upsert: remove any rows matching `where`, then insert
 * `values`. This is the idempotent "authored value replaces any cloned value"
 * pattern the keyed child-row effects use.
 */
export function upsertRow(table: string, where: Record<string, SqlValue>, values: Record<string, SqlValue>): SqlOp[] {
  return [
    { kind: 'deleteWhere', table, where },
    { kind: 'insertRow', table, values },
  ];
}
