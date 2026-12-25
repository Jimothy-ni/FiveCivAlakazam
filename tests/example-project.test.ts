/**
 * End-to-end test over a whole example project (tests/fixtures/examples/atlantis): parse → validate →
 * build → write to disk, exactly as the app's export button does. Keeps the
 * example (and the whole pipeline) honest.
 */

import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildMod } from '../src/core/build';
import { writeModToDisk } from '../src/core/write';
import { validateProject, hasErrors } from '../src/core/validate';
import type { ModProject } from '../src/core/types';
import { loadProject } from '../src/core/migrate';
import { ownFileName } from '../src/core/ids';

const exampleDir = join(__dirname, 'fixtures/examples/atlantis');

/** The example as the app opens it. */
function loadExample(): ModProject {
  return loadProject(JSON.parse(readFileSync(join(exampleDir, 'project.5cam.json'), 'utf8')));
}

describe('example project (Rise of Atlantis)', () => {
  it('validates without errors', () => {
    const issues = validateProject(loadExample());
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(hasErrors(issues)).toBe(false);
  });

  it('builds and writes a complete mod folder to disk', async () => {
    const project = loadExample();
    const result = buildMod(project, (assetId) => {
      const asset = project.assets.find((a) => a.id === assetId);
      expect(asset).toBeDefined();
      return readFileSync(join(exampleDir, 'assets', asset!.fileName));
    });

    const tempDir = await mkdtemp(join(tmpdir(), '5cam-test-'));
    try {
      const modDir = await writeModToDisk(result, tempDir);
      expect(modDir).toBe(join(tempDir, 'Rise of Atlantis (v 1)'));

      const modinfo = await readFile(join(modDir, 'Rise of Atlantis.modinfo'), 'utf8');
      // Every <File> entry in the modinfo must exist on disk with a matching name.
      const fileEntries = [...modinfo.matchAll(/<File md5="([0-9A-F]{32})" import="[01]">([^<]+)<\/File>/g)];
      expect(fileEntries.length).toBeGreaterThan(10);
      for (const [, , path] of fileEntries) {
        const s = await stat(join(modDir, path!));
        expect(s.size).toBeGreaterThan(0);
      }

      // DDS art for the imported civ icon exists at all standard sizes.
      const art = await readdir(join(modDir, 'Art'));
      for (const size of [256, 128, 80, 64, 45, 32]) {
        expect(art).toContain(`${ownFileName(project.properties.guid, 'CivAtlantis')}_${size}.dds`);
      }

      // The unique unit's SQL references the example civ.
      const unitSql = await readFile(join(modDir, 'SQL/Unit_Wave_Rider.sql'), 'utf8');
      expect(unitSql).toContain('CIVILIZATION_ATLANTIS');

      // The wonder hands out a free Work Boat (Building_FreeUnits) when built,
      // and yields culture from each worked Fish (Building_ResourceYieldChanges).
      const buildingSql = await readFile(join(modDir, 'SQL/Building_Grand_Aquarium.sql'), 'utf8');
      expect(buildingSql).toContain("INSERT INTO Building_FreeUnits (BuildingType, UnitType, NumUnits) VALUES ('BUILDING_GRAND_AQUARIUM', 'UNIT_WORKBOAT', 1);");
      expect(buildingSql).toContain(
        "INSERT INTO Building_ResourceYieldChanges (BuildingType, ResourceType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'RESOURCE_FISH', 'YIELD_CULTURE', 2);"
      );
      expect(buildingSql).toContain(
        "INSERT INTO Building_SeaPlotYieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'YIELD_FOOD', 1);"
      );
      // It houses a Scientist (Buildings.SpecialistType/Count) who yields science (Building_SpecialistYieldChanges).
      expect(buildingSql).toContain("SpecialistType = 'SPECIALIST_SCIENTIST'");
      expect(buildingSql).toContain(
        "INSERT INTO Building_SpecialistYieldChanges (BuildingType, SpecialistType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'SPECIALIST_SCIENTIST', 'YIELD_SCIENCE', 1);"
      );
      // It is coastal-only (Buildings.Water).
      expect(buildingSql).toContain('Water = 1');
      // It displays a Great Work of Art (Buildings.GreatWorkSlotType/Count).
      expect(buildingSql).toContain("GreatWorkSlotType = 'GREAT_WORK_SLOT_ART_ARTIFACT'");
      // It needs a Library first (Building_ClassesNeededInCity, by class: the file's Library became its class when it loaded, format 8).
      expect(buildingSql).toContain("INSERT INTO Building_ClassesNeededInCity (BuildingType, BuildingClassType) VALUES ('BUILDING_GRAND_AQUARIUM', 'BUILDINGCLASS_LIBRARY');");
      // Its science rises once Biology is researched (EnhancedYieldTech + Building_TechEnhancedYieldChanges).
      expect(buildingSql).toContain("EnhancedYieldTech = 'TECH_BIOLOGY'");
      expect(buildingSql).toContain(
        "INSERT INTO Building_TechEnhancedYieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_GRAND_AQUARIUM', 'YIELD_SCIENCE', 2);"
      );

      // The unique unit earns science from kills (Unit_YieldFromKills).
      expect(unitSql).toContain("INSERT INTO Unit_YieldFromKills (UnitType, YieldType, Yield) VALUES ('UNIT_WAVE_RIDER', 'YIELD_SCIENCE', 5);");

      // When built, it grants a free Lighthouse in your cities (Buildings.FreeBuilding, a class: the format-1 file's
      // Lighthouse is its class since format 9, as format 8 looked it up when the mod loaded).
      expect(buildingSql).toContain("FreeBuilding = 'BUILDINGCLASS_LIGHTHOUSE'");

      // The unique ability gives every city a free Harbor and a free Work Boat at
      // Sailing. Traits.FreeBuilding is Building-type-valued, so it is authored in
      // the XML trait row; Traits.FreeUnit is UnitClass-valued (the Work Boat's class since format 9), written in
      // the civ SQL with FreeUnitPrereqTech, after this mod's units exist.
      const civXml = await readFile(join(modDir, 'XML/Civ_Atlantis.xml'), 'utf8');
      expect(civXml).toContain('<FreeBuilding>BUILDING_HARBOR</FreeBuilding>');
      const civSql = await readFile(join(modDir, 'SQL/Civ_Atlantis_Art.sql'), 'utf8');
      expect(civSql).toContain("UPDATE Traits SET FreeUnit = 'UNITCLASS_WORKBOAT', FreeUnitPrereqTech = 'TECH_SAILING' WHERE Type = 'TRAIT_CHILDREN_OF_THE_SEA';");
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
