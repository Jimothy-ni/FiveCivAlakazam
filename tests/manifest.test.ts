import { describe, expect, it } from 'vitest';
import { buildAuditManifest, fileFormat } from '../src/core/manifest';
import { generateMod } from '../src/core/generate';
import { buildMod, BUILD_AUDIT_FILE } from '../src/core/build';
import { newProject, newCivilization, newBuilding, newPromotion, newTweak } from '../src/core/factory';
import { keyedYieldEdit, namesEdit } from './support/lists';

function sample() {
  const project = newProject('Audit Mod', 'Tester');
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
  const building = newBuilding('Grand Aquarium');
  building.ext.availability = { mode: 'wonder' };
  building.lists = { ...building.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
  const base = newPromotion('Base Strike');
  const variant = newPromotion('Sky Strike');
  variant.row = { ...variant.row, new: 'PROMOTION_BASE_STRIKE' };
  const tweak = newTweak('Cheaper Warriors'); // creates no database Type
  project.components.push(civ, building, variant, base, tweak);
  return project;
}

describe('build audit manifest', () => {
  it('summarises components, created types, and methods used', () => {
    const project = sample();
    const generated = generateMod(project);
    const manifest = buildAuditManifest(project, generated.files, generated.warnings);

    expect(manifest.mod).toEqual({ name: 'Audit Mod', version: 1 });
    expect(manifest.components).toHaveLength(5);

    // Created database types are sorted and exclude the tweak (which edits, not creates).
    expect(manifest.databaseTypesCreated).toContain('CIVILIZATION_ATLANTIS');
    expect(manifest.databaseTypesCreated).toContain('BUILDING_GRAND_AQUARIUM');
    expect(manifest.databaseTypesCreated).toContain('PROMOTION_SKY_STRIKE');
    expect(manifest.databaseTypesCreated.some((t) => t.startsWith('TWEAK_'))).toBe(false);
    expect([...manifest.databaseTypesCreated]).toEqual([...manifest.databaseTypesCreated].sort());

    // Only methods that actually contributed rows appear.
    const resourceMethod = manifest.methodsUsed.find((m) => m.id === 'building.resource_yield_changes');
    expect(resourceMethod).toEqual({ id: 'building.resource_yield_changes', label: 'Yield from each worked resource', rows: 1 });
    expect(manifest.methodsUsed.find((m) => m.id === 'building.terrain_yield_changes')).toBeUndefined();
  });

  it('lists files in load order: all XML database updates before SQL ones', () => {
    const project = sample();
    const generated = generateMod(project);
    const manifest = buildAuditManifest(project, generated.files, generated.warnings);

    const formats = manifest.files.map((f) => f.format);
    const lastXml = formats.lastIndexOf('xml');
    const firstSql = formats.indexOf('sql');
    expect(lastXml).toBeLessThan(firstSql);

    // A clone-and-author row that clones another project row comes after its source.
    const paths = manifest.files.map((f) => f.path);
    expect(paths.indexOf('SQL/Promotion_Base_Strike.sql')).toBeLessThan(paths.indexOf('SQL/Promotion_Sky_Strike.sql'));
    expect(manifest.loadOrderNote).toContain('XML');
  });

  it('classifies file formats by path', () => {
    expect(fileFormat('XML/Civ_Atlantis.xml')).toBe('xml');
    expect(fileFormat('SQL/Building_X.sql')).toBe('sql');
    expect(fileFormat('Art/CivAtlantis_256.dds')).toBe('art');
    expect(fileFormat('My Mod.modinfo')).toBe('modinfo');
    expect(fileFormat('readme.txt')).toBe('other');
  });

  it('buildMod writes the audit JSON into the mod folder but keeps it out of the modinfo', () => {
    const project = sample();
    const result = buildMod(project, () => Buffer.alloc(0));

    const audit = result.files.find((f) => f.path === BUILD_AUDIT_FILE);
    expect(audit).toBeDefined();
    expect(JSON.parse(audit!.content as string)).toEqual(result.manifest);

    // The audit file is a debug artifact: not registered in the .modinfo.
    const modinfo = result.files.find((f) => f.path === result.modinfoFileName)!.content as string;
    expect(modinfo).not.toContain(BUILD_AUDIT_FILE);
  });
});
