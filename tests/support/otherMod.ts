/**
 * A mod read for its settings, for the projects that hold one item of every kind: "Rows of another mod's
 * list" needs a list read from another mod. The rule only loads after it (References), so the database checks that run
 * without that mod find its list made empty first (generate/otherModList.ts) and accept the rows.
 */

import { newOtherModList } from '../../src/core/factory';
import type { ModProject, ModRelationship, OtherModListComponent } from '../../src/core/types';

export const OTHER_MOD_RULE: ModRelationship = {
  relation: 'reference',
  target: 'mod',
  id: '3f0c2a51-6d1e-4c7b-9a42-5b8e7d9f1a20',
  title: 'Wider World',
  learned: { version: 1, columns: [], tables: [{ table: 'SHARED_OPTIONS', columns: [{ column: 'Type', kind: 'text' }, { column: 'Value', kind: 'whole' }], ifNotExists: true }], unread: [] },
};

/** An item adding one row to the read mod's options list. */
export function otherModListItem(name = 'Wider World options'): OtherModListComponent {
  return { ...newOtherModList(name), ext: { mod: OTHER_MOD_RULE.id, table: 'SHARED_OPTIONS' }, lists: { SHARED_OPTIONS: { added: [{ Type: 'OPTION_FAST_START', Value: 1 }] } } };
}

/** The rule naming that mod, added to a project's rules. */
export function withOtherModRule(project: ModProject): ModProject {
  project.properties.modRelationships = [...(project.properties.modRelationships ?? []), OTHER_MOD_RULE];
  return project;
}

/** A mod this one needs, read as adding a setting to the unit and building kinds' rows. */
export const NEEDED_MOD_RULE: ModRelationship = {
  relation: 'dependency',
  target: 'mod',
  id: 'f1f1f1f1-2222-4333-8444-555555555555',
  title: 'Fixture Kinds',
  minVersion: 1,
  learned: { version: 1, columns: [{ table: 'UnitClasses', column: 'FixtureRank', kind: 'whole', default: 0 }, { table: 'BuildingClasses', column: 'FixtureReward', kind: 'flag', default: 0 }], tables: [], unread: [] },
};

/** The rule naming that mod, added to a project's rules. */
export function withNeededModRule(project: ModProject): ModProject {
  project.properties.modRelationships = [...(project.properties.modRelationships ?? []), NEEDED_MOD_RULE];
  return project;
}

/**
 * The shape the mods a project needs give the game's database before its files run (the game loads them first, game
 * test G515): their columns added and their tables made, from what 5CAM read of each (its `learned`), in the database
 * `schema` (the harness gives it to the base and the mod's copy alike, so only the mod's own effect shows). A mod it only
 * loads after is taken as missing, as its stand-ins are made for.
 */
export function neededModsSchema(project: ModProject, schema: string): string {
  return (project.properties.modRelationships ?? [])
    .filter((r) => r.relation === 'dependency' && r.target === 'mod' && r.learned)
    .flatMap((r) => [
      ...r.learned!.columns.map((c) => `ALTER TABLE ${schema}."${c.table}" ADD COLUMN "${c.column}"${c.default !== undefined && c.default !== null ? ` DEFAULT ${typeof c.default === 'number' ? c.default : `'${String(c.default).replace(/'/g, "''")}'`}` : ''};`),
      ...r.learned!.tables.map((t) => `CREATE TABLE IF NOT EXISTS ${schema}."${t.table}" (${t.columns.map((c) => `"${c.column}"`).join(', ')});`),
    ])
    .join('\n');
}
