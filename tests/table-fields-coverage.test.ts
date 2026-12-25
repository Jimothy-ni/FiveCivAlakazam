// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';

// The friendly editors expose every column of their table — featured controls
// plus the grouped tabs — with no raw "add a column" escape hatch. A column may
// instead be deliberately hidden (TableFields.hidden), with a reason. This test
// fails if a column is left uncovered, listed twice, doesn't exist, or is
// hidden without a reason, so the promise "every column has a friendly field
// or a stated reason it has none" can't silently regress.
describe('table field coverage', () => {
  for (const [table, fields] of Object.entries(TABLE_FIELDS)) {
    it(`${table} exposes every column exactly once`, () => {
      const all = DB_TABLE_COLUMNS[table];
      expect(all, `unknown table ${table}`).toBeTruthy();

      const hidden = fields.hidden ?? [];
      const covered = [...fields.featured, ...columnGroupColumns(fields.groups), ...hidden.map((h) => h.column)];

      // A hidden column says why it is not offered.
      expect(hidden.filter((h) => !h.reason.trim()).map((h) => h.column), `hidden columns with no reason in ${table}`).toEqual([]);

      // No column is bound by two controls.
      const dups = covered.filter((c, i) => covered.indexOf(c) !== i);
      expect(dups, `duplicate columns in ${table}`).toEqual([]);

      // Every referenced column is a real column of the table.
      const unknown = covered.filter((c) => !all!.includes(c));
      expect(unknown, `unknown columns in ${table}`).toEqual([]);

      // Every real column is reachable somewhere in the editor.
      const coveredSet = new Set(covered);
      const missing = all!.filter((c) => !coveredSet.has(c));
      expect(missing, `columns with no friendly field in ${table}`).toEqual([]);
    });
  }
});
