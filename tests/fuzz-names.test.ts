import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { newProject, newBuilding } from '../src/core/factory';
import { componentTypeName, toTypeFragment } from '../src/core/ids';
import { runSqlDryRun, countRows } from './support/sqlFixture';
import { WEIRD_NAMES, displayName } from './support/weirdNames';

// The app turns human text into database ids, file names and SQL string
// literals — exactly where edge cases bite. Each must come out safe and the SQL
// must run. (The XML text is checked in fuzz-names-xml.test.ts, which needs a
// DOM parser and so runs in jsdom, where node:sqlite cannot load.)

describe('fuzz: weird component names', () => {
  for (const name of WEIRD_NAMES) {
    const display = displayName(name);

    it(`generates safe output for ${display}`, () => {
      const project = newProject('Fuzz', 'T');
      const b = newBuilding(name);
      b.row = { ...b.row, new: 'BUILDING_LIBRARY' };
      project.components.push(b);

      // Generation never throws, whatever the name.
      const generated = generateMod(project);

      // The database identifier is always a clean SCREAMING_SNAKE Type.
      const type = componentTypeName('building', b);
      expect(type).toMatch(/^BUILDING_[A-Z0-9_]+$/);
      const stripped = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      if (!/[A-Za-z0-9]/.test(stripped)) {
        expect(toTypeFragment(name)).toBe('UNNAMED'); // nothing usable -> safe fallback
      }

      // Every generated file path is built only from filesystem-safe characters
      // (letters, digits, _, ., /) — no spaces, quotes, control chars or `..`.
      for (const f of generated.files) {
        expect(f.path).toMatch(/^[A-Za-z0-9_./]+$/);
        expect(f.path).not.toContain('..');
      }

      // The generated SQL executes — proving quotes/control chars are escaped and
      // the injection attempt is inert (it lands as data, not a second statement).
      const sql = generated.files.filter((f) => f.path.endsWith('.sql'));
      const db = runSqlDryRun(sql, { Buildings: [{ ID: 1, Type: 'BUILDING_LIBRARY', BuildingClass: 'BUILDINGCLASS_LIBRARY' }] });
      expect(countRows(db, 'Buildings', { Type: type })).toBe(1);
      // The injection target table is untouched (still just our seeded library + the new row).
      expect(countRows(db, 'Buildings')).toBe(2);
      db.close();
    });
  }

  it('takes a name of only punctuation, and refuses only one nobody could see', () => {
    const errors = (name: string) => {
      const project = newProject('Fuzz', 'T');
      project.components.push({ ...newBuilding(name), row: { new: 'BUILDING_LIBRARY' } });
      return validateProject(project).filter((i) => i.severity === 'error').map((i) => i.message);
    };
    expect(errors('!!!')).toEqual([]);
    expect(errors('\u200b\u2060').join()).toMatch(/only invisible characters/);
  });
});
