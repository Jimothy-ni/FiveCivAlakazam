/**
 * Clone-coverage catalogue: the single source of which child tables each clone
 * copies. It must be well-formed, it must actually drive the generators (so the
 * audit file's list of them can't drift from emitted SQL), and the build manifest
 * must report coverage — copied tables and documented omissions — per cloning kind.
 */

import { describe, expect, it } from 'vitest';
import { CLONE_RELATIONSHIPS, CLONED_KINDS, cloneChildTables, cloneRelationship } from '../src/core/schema/cloneCoverage';
import { METHOD_CATALOG } from '../src/core/methodCatalog';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { generateMod } from '../src/core/generate';
import { buildAuditManifest } from '../src/core/manifest';
import { newProject, newBuilding, newUnit, newPolicy, newImprovement, newTechnology } from '../src/core/factory';


describe('clone-coverage catalogue', () => {
  it('is well-formed: Type key, FK columns, no table listed both copied and omitted', () => {
    for (const r of CLONE_RELATIONSHIPS) {
      expect(r.parentKey).toBe('Type');
      expect(r.parentTable.length, r.kind).toBeGreaterThan(0);
      const copied = r.copied.map((t) => t.table);
      // No duplicate copied tables.
      expect(new Set(copied).size, `${r.kind} duplicate copied`).toBe(copied.length);
      // Every copied child table carries a foreign-key column.
      for (const t of r.copied) expect(t.parentColumn.length, `${r.kind}/${t.table}`).toBeGreaterThan(0);
      // A table is either copied or documented-omitted, never both.
      for (const o of r.omitted) expect(copied, `${r.kind}/${o.table}`).not.toContain(o.table);
      // A relationship that copies nothing must explain itself (improvement/era).
      if (copied.length === 0) expect(r.note, r.kind).toBeTruthy();
    }
  });

  it('documents the deliberate policy prerequisite omission', () => {
    const policy = cloneRelationship('policy')!;
    expect(policy.omitted.map((o) => o.table)).toEqual(
      expect.arrayContaining(['Policy_PrereqPolicies', 'Policy_PrereqORPolicies'])
    );
  });

  it('the improvement clone is row-only; the era clone copies its music and voice-over', () => {
    expect(cloneChildTables('improvement')).toEqual([]);
    expect(cloneChildTables('era').map((t) => t.table)).toEqual(['Era_Soundtracks', 'Era_NewEraVOs', 'Era_CitySoundscapes']);
  });
});

describe('the catalogue drives the generators', () => {
  it('the kinds that share the cloned-row generator are CLONED_KINDS, in registry order', () => {
    expect([...CLONED_KINDS]).toEqual(COMPONENT_KINDS.filter((k) => COMPONENT_DEFS[k].generate === COMPONENT_DEFS.promotion.generate));
  });

  it('the method catalogue names every list a copy brings', () => {
    const copies = METHOD_CATALOG.filter((m) => m.category === 'cloneRow');
    for (const r of CLONE_RELATIONSHIPS) {
      const named = copies.filter((m) => m.componentKinds.includes(r.kind)).flatMap((m) => m.tables);
      expect(named, r.kind).toEqual(expect.arrayContaining([r.parentTable, ...r.copied.map((t) => t.table)]));
    }
  });

  it('a cloned building emits exactly the catalogue\'s copied child tables', () => {
    const project = newProject('Cov', 'T');
    const b = newBuilding('Grand Aquarium');
    b.row = { ...b.row, new: 'BUILDING_HARBOR' };
    project.components.push(b);
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content as string;
    for (const t of cloneChildTables('building')) {
      expect(sql, t.table).toContain(t.table);
    }
  });

  it('a cloned unit emits exactly the catalogue\'s copied child tables', () => {
    const project = newProject('Cov', 'T');
    const u = newUnit('Wave Rider');
    u.row = { ...u.row, new: 'UNIT_TRIREME' };
    project.components.push(u);
    const sql = generateMod(project).files.find((f) => f.path === 'SQL/Unit_Wave_Rider.sql')!.content as string;
    for (const t of cloneChildTables('unit')) {
      expect(sql, t.table).toContain(t.table);
    }
  });
});

describe('manifest clone coverage', () => {
  it('reports copied tables and documented omissions per cloning kind present', () => {
    const project = newProject('Cov', 'T');
    const b = newBuilding('Grand Aquarium');
    b.row = { ...b.row, new: 'BUILDING_HARBOR' };
    const p = newPolicy('Thalassocracy');
    p.row = { ...p.row, new: 'POLICY_LIBERTY' };
    project.components.push(b, p);

    const generated = generateMod(project);
    const manifest = buildAuditManifest(project, generated.files, generated.warnings);

    const building = manifest.cloneCoverage.find((c) => c.kind === 'building')!;
    expect(building.parentTable).toBe('Buildings');
    expect(building.copied).toContain('Building_YieldChanges');
    expect(building.copied).toEqual(cloneChildTables('building').map((t) => t.table));

    const policy = manifest.cloneCoverage.find((c) => c.kind === 'policy')!;
    expect(policy.omitted.map((o) => o.table)).toContain('Policy_PrereqPolicies');
  });

  it('reports row-only clone coverage with a note, and nothing for non-cloning kinds', () => {
    const project = newProject('Cov', 'T');
    const imp = newImprovement('Kelp Farm');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    project.components.push(imp, newTechnology('Hydrodynamics'));

    const generated = generateMod(project);
    const manifest = buildAuditManifest(project, generated.files, generated.warnings);

    const improvement = manifest.cloneCoverage.find((c) => c.kind === 'improvement')!;
    expect(improvement.copied).toEqual([]);
    expect(improvement.note).toBeTruthy();
    // Technology authors new rows; it is not a clone-a-base-row kind.
    expect(manifest.cloneCoverage.some((c) => c.kind === 'technology')).toBe(false);
  });
});
