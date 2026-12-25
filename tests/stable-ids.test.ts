import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rename, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject, newBuilding, newCivilization, newTechnology, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { buildMod, ExportValidationError } from '../src/core/build';
import { validateProject, hasErrors } from '../src/core/validate';
import { DEV_FORMATS, loadProject, freezeDatabaseIds } from '../src/core/migrate';
import { writeModToDisk } from '../src/core/write';
import type { ModProject } from '../src/core/types';
import { CURRENT_FORMAT_VERSION } from '../src/core/types';
import { namesEdit } from './support/lists';
import { fakeBuildResult } from './support/fakeBuild';
import { asFormat9 } from './support/format9';

function buildingProject() {
  const project = newProject('Aquatic Mod', 'Tester');
  const building = freezeDatabaseIds({ ...project, components: [newBuilding('Grand Aquarium')] }).components[0]!;
  project.components.push(building);
  return { project, buildingId: building.id };
}

describe('stable database ids', () => {
  it('freezes a dbName from the display name and keeps it through a rename', () => {
    const { project, buildingId } = buildingProject();
    const before = generateMod(project).files.find((f) => f.path === 'SQL/Building_Grand_Aquarium.sql')!.content;
    expect(before).toContain("'BUILDING_GRAND_AQUARIUM'");

    // Rename the display label; the database Type must not move.
    const renamed: ModProject = {
      ...project,
      components: project.components.map((c) => (c.id === buildingId ? { ...c, name: 'Grand Aquarium of the Deep' } : c)),
    };
    const after = generateMod(renamed).files;
    const sql = after.find((f) => f.path.startsWith('SQL/Building_'))!.content;
    // Type and every derived identifier stay on the frozen dbName…
    expect(sql).toContain("'BUILDING_GRAND_AQUARIUM'");
    expect(sql).not.toContain('BUILDING_GRAND_AQUARIUM_OF_THE_DEEP');
    // …while the friendly display name (text row) follows the rename.
    const text = after.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(text).toContain('Grand Aquarium of the Deep');
  });

  it('migrates a v1 project by deriving dbName from each component name', () => {
    const unit = newUnit('Wave Rider');
    delete (unit as unknown as Record<string, unknown>).dbName;
    const v1 = {
      formatVersion: 1,
      properties: newProject('Old Mod', 'Author').properties,
      components: [asFormat9(unit)],
      assets: [],
    };

    const loaded = loadProject(JSON.parse(JSON.stringify(v1)));
    expect(loaded.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    expect(loaded.components[0]!.dbName).toBe('WAVE_RIDER');
  });

  it('rejects a project from a newer app', () => {
    // (Format 14 was a development format, read as 13.)
    const future = { ...newProject('M', 'A'), formatVersion: Math.max(CURRENT_FORMAT_VERSION, ...DEV_FORMATS) + 1 };
    expect(() => loadProject(future)).toThrow(/newer version/);
  });

  it('does not freeze an unusable (UNNAMED) id from a blank/symbol-only name', () => {
    const project = newProject('M', 'A');
    const blank = newBuilding('');
    delete blank.dbName;
    project.components.push(blank);

    // A still-unnameable component keeps no frozen id, so a later rename can
    // still set the real one (no permanent BUILDING_UNNAMED).
    const frozen = freezeDatabaseIds(project);
    expect(frozen.components[0]!.dbName).toBeUndefined();

    const named = freezeDatabaseIds({
      ...frozen,
      components: [{ ...frozen.components[0]!, name: 'Grand Aquarium' }],
    });
    expect(named.components[0]!.dbName).toBe('GRAND_AQUARIUM');
  });

  it('freezeDatabaseIds is idempotent and only fills missing ids', () => {
    const { project } = buildingProject();
    const once = freezeDatabaseIds(project);
    const twice = freezeDatabaseIds(once);
    expect(twice).toBe(once); // no change → same reference
    expect(once.components[0]!.dbName).toBe('GRAND_AQUARIUM');
  });

  it('flags two components that resolve to the same database id', () => {
    const project = newProject('M', 'A');
    const a = { ...newBuilding('Grand Aquarium'), dbName: 'GRAND_AQUARIUM' };
    const b = { ...newBuilding('Totally Different'), dbName: 'GRAND_AQUARIUM' };
    project.components.push(a, b);
    const issues = validateProject(project);
    expect(hasErrors(issues)).toBe(true);
    expect(issues.some((i) => i.message.includes('BUILDING_GRAND_AQUARIUM'))).toBe(true);
  });
});

describe('stable leader and trait identities', () => {
  it('freezes leader and trait db ids and keeps them through a rename', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    civ.ext.leader.name = 'Queen Keto';
    civ.ext.ability.name = 'Children of the Sea';
    const project = newProject('M', 'A');
    const frozen = freezeDatabaseIds({ ...project, components: [civ] });
    const fc = frozen.components[0]! as typeof civ;
    expect(fc.ext.leader.dbName).toBe('QUEEN_KETO');
    expect(fc.ext.ability.dbName).toBe('CHILDREN_OF_THE_SEA');

    // Rename the leader and the ability; the database identities must not move.
    const renamed: ModProject = {
      ...frozen,
      components: [{ ...fc, ext: { ...fc.ext, leader: { ...fc.ext.leader, name: 'King Triton' }, ability: { ...fc.ext.ability, name: 'Lords of the Deep' } } }],
    };
    const civXml = generateMod(renamed).files.find((f) => f.path.startsWith('XML/Civ_'))!.content;
    expect(civXml).toContain('LEADER_QUEEN_KETO');
    expect(civXml).toContain('TRAIT_CHILDREN_OF_THE_SEA');
    expect(civXml).not.toContain('LEADER_KING_TRITON');
    expect(civXml).not.toContain('TRAIT_LORDS_OF_THE_DEEP');
    // The display names still follow the rename, in the in-game text.
    const text = generateMod(renamed).files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(text).toContain('King Triton');
    expect(text).toContain('Lords of the Deep');
  });

  it('migrates a v2 civilization up to current format by freezing its leader and trait ids', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    civ.ext.leader.name = 'Queen Keto';
    civ.ext.ability.name = 'Children of the Sea';
    // A v2 file: the component already has a frozen dbName, but leader/trait don't.
    const v2 = {
      formatVersion: 2,
      properties: newProject('Old', 'A').properties,
      components: [asFormat9({ ...civ, dbName: 'ATLANTIS' })],
      assets: [],
    };

    const loaded = loadProject(JSON.parse(JSON.stringify(v2)));
    expect(loaded.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    const c = loaded.components[0]! as typeof civ;
    expect(c.ext.leader.dbName).toBe('QUEEN_KETO');
    expect(c.ext.ability.dbName).toBe('CHILDREN_OF_THE_SEA');
    // v3 → v4 also baselines the (empty) project prefix once content is present.
    expect(loaded.properties.frozenTypePrefix).toBe('');
  });

  it('migrates a v4 civilization to v5 by dropping the redundant uniqueComponentIds list', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    // A v4 file still carries the old reverse-link list on the civilization.
    const v4 = {
      formatVersion: 4,
      properties: { ...newProject('Old', 'A').properties, frozenTypePrefix: '' },
      components: [{ ...asFormat9({ ...civ, dbName: 'ATLANTIS' }), uniqueComponentIds: ['c1', 'c2'] }],
      assets: [],
    };

    const loaded = loadProject(JSON.parse(JSON.stringify(v4)));
    expect(loaded.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    expect('uniqueComponentIds' in loaded.components[0]!).toBe(false);
  });

  it('back-fills a field a hand-edited current-format file omits, keeping saved values', () => {
    const building = newBuilding('Aqueduct');
    const raw: Record<string, unknown> = { ...building, dbName: 'AQUEDUCT', columns: { Cost: 250 } };
    delete raw.availability; // a record a hand-edit could drop
    const project = { ...newProject('M', 'A'), components: [raw] };

    const loaded = loadProject(JSON.parse(JSON.stringify(project)));
    const loadedBuilding = loaded.components[0]! as typeof building;
    // The omitted field is restored to its factory default (so later reads can't crash)…
    expect(loadedBuilding.ext.availability).toEqual({ mode: 'everyone' });
    // …while a value present in the file is preserved over the default.
    expect(loadedBuilding.columns.Cost).toBe(250);
    // A file with no column edits has none, never a factory's (a new technology starts with its four set).
    const tech: Record<string, unknown> = { ...newTechnology('T'), dbName: 'T' };
    delete tech.columns;
    const t = loadProject(JSON.parse(JSON.stringify({ ...newProject('M', 'A'), components: [tech] }))).components[0]!;
    expect(t.columns).toEqual({});
  });
});

describe('export re-runs validation', () => {
  it('refuses to build a project with validation errors', () => {
    const project = newProject('M', 'A');
    const unit = newUnit('Lonely');
    unit.ext.availability = { mode: 'unique', civilizationComponentId: null }; // error: no civ
    project.components.push(unit);
    expect(hasErrors(validateProject(project))).toBe(true);
    expect(() => buildMod(project, () => Buffer.alloc(0))).toThrow(ExportValidationError);
  });

  it('builds a valid project normally', () => {
    const { project } = buildingProject();
    expect(() => buildMod(project, () => Buffer.alloc(0))).not.toThrow();
  });
});

describe('atomic export', () => {
  const fakeResult = fakeBuildResult;

  it('replaces a previous export and leaves no temp/backup folders', async () => {
    const base = await mkdtemp(join(tmpdir(), '5cam-export-'));
    try {
      await writeModToDisk(fakeResult('My Mod (v 1)', 'first'), base);
      const modDir = await writeModToDisk(fakeResult('My Mod (v 1)', 'second'), base);
      expect(await readFile(join(modDir, 'SQL/A.sql'), 'utf8')).toBe('second');
      const entries = await readdir(base);
      expect(entries).toEqual(['My Mod (v 1)']); // no .5cam-tmp / .5cam-bak left behind
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('leaves the previous export intact when the new build fails to stage', async () => {
    const base = await mkdtemp(join(tmpdir(), '5cam-export-'));
    try {
      await writeModToDisk(fakeResult('My Mod (v 1)', 'good'), base);
      // A NUL byte in a path makes writeFile throw mid-staging.
      const broken = fakeResult('My Mod (v 1)', 'bad');
      broken.files[0]!.path = `SQL/${String.fromCharCode(0)}.sql`;
      await expect(writeModToDisk(broken, base)).rejects.toThrow(/could not be written/);
      // The previous export survives untouched and no scratch folders remain.
      expect(await readFile(join(base, 'My Mod (v 1)', 'SQL/A.sql'), 'utf8')).toBe('good');
      expect(await readdir(base)).toEqual(['My Mod (v 1)']);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('recovers a backup orphaned by a crash mid-swap, even if the next build fails', async () => {
    const base = await mkdtemp(join(tmpdir(), '5cam-export-'));
    try {
      // Simulate a previous run that crashed after moving the live export aside
      // to .5cam-bak but before swapping the new one in: only the backup exists.
      await writeModToDisk(fakeResult('My Mod (v 1)', 'good'), base);
      await rename(join(base, 'My Mod (v 1)'), join(base, 'My Mod (v 1).5cam-bak'));

      // The next export fails to stage; it must first recover the orphaned backup
      // rather than delete it, so the last good export survives.
      const broken = fakeResult('My Mod (v 1)', 'bad');
      broken.files[0]!.path = `SQL/${String.fromCharCode(0)}.sql`;
      await expect(writeModToDisk(broken, base)).rejects.toThrow(/could not be written/);

      expect(await readFile(join(base, 'My Mod (v 1)', 'SQL/A.sql'), 'utf8')).toBe('good');
      expect(await readdir(base)).toEqual(['My Mod (v 1)']);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('does not freeze a current-version component on load: ids freeze at export', () => {
    const project = newProject('M', 'A');
    project.components.push(newUnit('Phalanx'));
    const loaded = loadProject(JSON.parse(JSON.stringify(project)));
    expect(loaded.components[0]!.dbName).toBeUndefined();
    // Renaming before the first export still renames the Type.
    loaded.components[0]!.name = 'Hoplite';
    expect(freezeDatabaseIds(loaded).components[0]!.dbName).toBe('HOPLITE');
  });
});

