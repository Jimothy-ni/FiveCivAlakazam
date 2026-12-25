/**
 * Copied rows, identifiers, loops and file
 * names, one block each. Clone-order checks run the generated
 * SQL on the real all-DLC database export (tests/support/civ5dbReal).
 */

import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { civilizationStarter } from './support/starter';
import * as F from '../src/core/factory';
import { markedProject } from './support/ownFiles';
import { validateProject } from '../src/core/validate';
import { validateOutputCollisions } from '../src/core/validate/collisions';
import { generateMod } from '../src/core/generate';
import { freezeDatabaseIds } from '../src/core/migrate';
import { buildMod } from '../src/core/build';
import { MANAGED_COLUMNS } from '../src/core/schema/managedColumns';
import type { ModProject, ValidationIssue } from '../src/core/types';
import { realDb, rows, generatedSql } from './support/civ5dbReal';
import { sampleProject } from './support/sampleProject';
import { neededEdit, pickEdit, yieldEdit } from './support/lists';
import { withAsset } from '../src/core/types';

const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error');
const errorText = (p: ModProject) => errors(p).map((i) => i.message);

describe('tweaks have no stand-in identifier', () => {
  it('a tweak renamed after freezing does not clash with a new tweak of its old display name', () => {
    const p = F.newProject('T', 'me');
    const a = F.newTweak('Alpha');
    a.area = 'unit';
    a.row = { existing: 'UNIT_WARRIOR' };
    a.columns = { Combat: 9 };
    p.components.push(a);
    const frozen = freezeDatabaseIds(p);
    const renamed = { ...frozen.components[0]!, name: 'Beta' };
    const b = F.newTweak('Beta');
    b.area = 'unit';
    b.row = { existing: 'UNIT_SPEARMAN' };
    b.columns = { Combat: 12 };
    const q = { ...frozen, components: [renamed, b] };
    // Two different files are written, so nothing clashes.
    expect(new Set(generateMod(q).files.map((f) => f.path)).size).toBe(generateMod(q).files.length);
    expect(errorText(q)).toEqual([]);
  });

  it('two tweaks that write one file are still caught, by the file-path pass', () => {
    const p = F.newProject('T', 'me');
    const a = F.newTweak('Iron Rule');
    const b = F.newTweak('iron rule');
    for (const t of [a, b]) {
      t.area = 'unit';
      t.row = { existing: 'UNIT_WARRIOR' };
      t.columns = { Combat: 9 };
    }
    p.components.push(a, b);
    const clash = errorText(p).find((m) => m.includes('SQL/Tweak_Iron_Rule.sql'));
    // The collision names the later one as the one to rename (neither is frozen).
    expect(clash).toContain('Rename “iron rule”.');
  });
});

describe('building requirement loops', () => {
  function project() {
    const p = F.newProject('B', 'me');
    p.properties.typePrefix = 'ZZ';
    return p;
  }

  it('refuses a building that requires itself', () => {
    const p = project();
    const c = F.newBuilding('Self Ref');
    // Needed buildings are classes since format 8: its own class.
    c.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_ZZ_SELF_REF']) };
    p.components.push(c);
    const e = errors(p).filter((i) => i.componentId === c.id);
    expect(e.some((i) => /requires itself/.test(i.message) && i.field === 'Building_ClassesNeededInCity')).toBe(true);
  });

  it('refuses a unique building that requires the building of its own class', () => {
    const p = project();
    const civ = civilizationStarter('Foo')[0];
    const u = F.newBuilding('Uniq Lib');
    u.row = { ...u.row, new: 'BUILDING_LIBRARY' };
    u.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    u.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_LIBRARY']) };
    p.components.push(civ, u);
    expect(errors(p).some((i) => i.componentId === u.id && /of its own kind/.test(i.message))).toBe(true);
  });

  it('refuses two buildings that require each other, in either list order', () => {
    for (const order of ['ab', 'ba']) {
      const p = project();
      const a = F.newBuilding('Annex');
      const b = F.newBuilding('Base Hall');
      a.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_ZZ_BASE_HALL']) };
      b.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_ZZ_ANNEX']) };
      p.components.push(...(order === 'ab' ? [a, b] : [b, a]));
      const loops = errors(p).filter((i) => /loop back to it/.test(i.message));
      expect(loops.map((i) => i.componentId).sort(), order).toEqual([a.id, b.id].sort());
    }
  });

  it('refuses a building that grants itself as its free building', () => {
    const p = project();
    const a = F.newBuilding('Annex');
    // Buildings.FreeBuilding names a class (its own here).
    a.columns = { ...a.columns, FreeBuilding: 'BUILDINGCLASS_ZZ_ANNEX' };
    p.components.push(a);
    expect(errors(p).some((i) => i.componentId === a.id && i.field === 'FreeBuilding' && /grant itself/.test(i.message))).toBe(true);
  });

  it('accepts a chain that does not loop', () => {
    const p = project();
    const a = F.newBuilding('Annex');
    const b = F.newBuilding('Base Hall');
    a.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_ZZ_BASE_HALL', 'BUILDINGCLASS_LIBRARY']) };
    a.columns = { ...a.columns, FreeBuilding: 'BUILDINGCLASS_ZZ_BASE_HALL' };
    p.components.push(a, b);
    expect(errorText(p)).toEqual([]);
  });
});

describe('clones inherit the same rows whatever the component order', () => {
  const TABLES = /^(UnitGameplay2DScripts|Buildings|BuildingClasses|Building_.*|Units|UnitClasses|Unit_.*|Improvements|Improvement_.*|Builds|BuildFeatures|Resources|Resource_.*)$/;

  function run(order: 'editorsFirst' | 'clonesFirst') {
    const p = F.newProject('O', 'me');
    p.properties.typePrefix = 'ZZ';
    const tweak = F.newTweak('Lib');
    tweak.area = 'building';
    tweak.row = { existing: 'BUILDING_LIBRARY' };
    tweak.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 5 }] } };
    const room = F.newBuilding('Reading Room');
    room.row = { ...room.row, new: 'BUILDING_LIBRARY' };
    const imp = F.newImprovement('Kelp Farm');
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    imp.ext.builderUnits = ['UNIT_WORKER'];
    imp.ext.resourceTypes = ['RESOURCE_BANANA'];
    const delver = F.newUnit('Delver');
    delver.row = { ...delver.row, new: 'UNIT_WORKER' };
    const fig = F.newResource('Sea Fig');
    fig.row = { ...fig.row, new: 'RESOURCE_BANANA' };
    p.components.push(...(order === 'editorsFirst' ? [tweak, imp, room, delver, fig] : [room, delver, fig, tweak, imp]));
    const db = realDb(TABLES);
    db.exec(generatedSql(p));
    return {
      science: rows(db, "SELECT Yield FROM Building_YieldChanges WHERE BuildingType='BUILDING_ZZ_READING_ROOM' AND YieldType='YIELD_SCIENCE'"),
      builds: rows(db, "SELECT BuildType FROM Unit_Builds WHERE UnitType='UNIT_ZZ_DELVER' AND BuildType LIKE '%ZZ%'"),
      worked: rows(db, "SELECT ImprovementType FROM Improvement_ResourceTypes WHERE ResourceType='RESOURCE_ZZ_SEA_FIG' AND ImprovementType LIKE '%ZZ%'"),
    };
  }

  it('a tweak, a worker build action and a resource list on a source reach its clones in both orders', () => {
    const first = run('editorsFirst');
    expect(first.science).toEqual([{ Yield: 5 }]);
    expect(first.builds).toEqual([{ BuildType: 'BUILD_ZZ_KELP_FARM' }]);
    expect(first.worked).toEqual([{ ImprovementType: 'IMPROVEMENT_ZZ_KELP_FARM' }]);
    expect(run('clonesFirst')).toEqual(first);
  });

  it('keeps every XML file ahead of every SQL file', () => {
    const { project } = sampleProject();
    const t = F.newTweak('Lib');
    t.area = 'building';
    t.row = { existing: 'BUILDING_LIBRARY' };
    t.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 5 }] } };
    project.components.unshift(t);
    const paths = generateMod(project).files.map((f) => f.path);
    const lastXml = paths.map((p) => p.endsWith('.xml')).lastIndexOf(true);
    const firstSql = paths.findIndex((p) => p.endsWith('.sql'));
    expect(lastXml).toBeLessThan(firstSql);
  });
});

describe('Dawn of Man and base art file names', () => {
  it('a civ named after a base leader does not write that leader\'s Dawn of Man file', () => {
    const p = markedProject('D', 'me');
    p.assets = [{ id: 'd', fileName: 'd.png', originalName: 'd.png', width: 1024, height: 768 }];
    const [civ] = civilizationStarter('Washington');
    civ.assets = withAsset(civ.assets, 'dawnOfMan', 'd');
    p.components.push(civ);
    const names = generateMod(p).imageJobs.map((j) => j.fileName);
    expect(names).toEqual(['FC_AB12CD34_DOM_CivWashington.dds']);
  });

  it('the collision pass refuses an art file named like a base-game file', () => {
    const p = F.newProject('D', 'me');
    const [civ] = civilizationStarter('Washington');
    p.components.push(civ);
    const generated = generateMod(p);
    generated.imageJobs.push({ kind: 'dawnOfMan', fit: 'fit', assetId: 'd', fileName: 'dom_washington.DDS', width: 1024, height: 768, componentId: civ.id });
    const issues: ValidationIssue[] = [];
    validateOutputCollisions(p, issues, new Set(), generated);
    expect(issues.some((i) => i.componentId === civ.id && /same name as a file of the game/.test(i.message))).toBe(true);
  });
});

describe('Civilopedia tags carry a 5CAM marker', () => {
  it('civ and leader tags can never equal a base tag', () => {
    const p = F.newProject('E', 'me');
    const [civ] = civilizationStarter('Mongol Horde');
    civ.ext.leader.name = 'Genghis';
    p.components.push(civ);
    const g = generateMod(p);
    const xml = g.files.find((f) => f.path.startsWith('XML/Civ_'))!.content as string;
    const tags = [...xml.matchAll(/<CivilopediaTag>([^<]+)<\/CivilopediaTag>/g)].map((m) => m[1]);
    expect(tags.sort()).toEqual(['TXT_KEY_CIV5_5CAM_MONGOL_HORDE', 'TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_GENGHIS']);
    const text = g.files.find((f) => f.path === 'XML/GameText.xml')!.content as string;
    expect(text).toContain('Tag="TXT_KEY_CIVILOPEDIA_LEADERS_5CAM_GENGHIS_TEXT_1"');
    expect(text).toContain('Tag="TXT_KEY_CIV5_5CAM_MONGOL_HORDE_HEADING_1"');
    expect(text).not.toContain('Tag="TXT_KEY_CIVILOPEDIA_LEADERS_GENGHIS_');
  });
});

describe('removing a yield with 0 is explained, never contradicted', () => {
  it('a tweak removing a worked-resource yield says so and is not "no changes"', () => {
    const p = F.newProject('T', 'me');
    const t = F.newTweak('Stone');
    t.area = 'building';
    t.row = { existing: 'BUILDING_STONE_WORKS' };
    // The format-6 add-ons' 0s, as their lists' removals (format 7).
    t.lists = {
      Building_ResourceYieldChanges: { removed: [{ ResourceType: 'RESOURCE_STONE', YieldType: 'YIELD_PRODUCTION' }] },
      Building_YieldChanges: { removed: [{ YieldType: 'YIELD_CULTURE' }] },
    };
    p.components.push(t);
    const g = generateMod(p);
    const details = g.explain[0]!.details.join('\n');
    // In the lists' words (format 7): the row it removes, and a key the game's row lacks.
    expect(details).toContain('Yields from worked resources, removed: +1 Production (Stone)');
    expect(details).toContain('Yields added to the city, removed: Culture');
    expect(details).not.toMatch(/No changes to|culture set to 0/);
    expect(g.warnings.some((w) => /does nothing yet/.test(w.message))).toBe(false);
  });

  it('a building and a unit give one line per removed yield, and do not also say they keep them', () => {
    const p = F.newProject('T', 'me');
    const b = F.newBuilding('Plain Hall');
    b.row = { ...b.row, new: 'BUILDING_LIBRARY' };
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_SCIENCE: 0, YIELD_CULTURE: 0 }) };
    const u = F.newUnit('Quiet');
    u.lists = { ...u.lists, Unit_YieldFromKills: yieldEdit({ YIELD_FAITH: 0 }) };
    p.components.push(b, u);
    const g = generateMod(p);
    const bd = g.explain.find((e) => e.componentId === b.id)!.details;
    // Lists since format 8: one line names every row the list removes.
    expect(bd.filter((d) => /^Yields added to the city, removed: .*Science.*Culture/.test(d))).toHaveLength(1);
    expect(bd.some((d) => /Keeps the yields/.test(d))).toBe(false);
    const ud = g.explain.find((e) => e.componentId === u.id)!.details;
    // A list since format 8: its removal is worded as every list's.
    expect(ud.filter((d) => /^Yield from kills, removed: .*Faith/.test(d))).toHaveLength(1);
  });
});

describe('one list of columns the app sets itself', () => {
  it('names the columns the generators write', () => {
    expect(MANAGED_COLUMNS.Policies!.has('Strategy')).toBe(true);
    expect(MANAGED_COLUMNS.Policies!.has('IconAtlasAchieved')).toBe(true);
    expect(MANAGED_COLUMNS.UnitPromotions!.has('PediaEntry')).toBe(true);
    expect(MANAGED_COLUMNS.Eras!.has('Abbreviation')).toBe(true);
    expect(MANAGED_COLUMNS.Buildings!.has('Quote')).toBe(true);
  });

  it('validation refuses them, with the bare column as the field', () => {
    const p = F.newProject('M', 'me');
    const pol = F.newPolicy('Sea Law');
    pol.columns = { IconAtlasAchieved: 'X', Strategy: 'Y' };
    const promo = F.newPromotion('Deep Diver');
    promo.columns = { PediaEntry: 'X' };
    const era = F.newEra('Deep Era');
    era.columns = { ...era.columns, Abbreviation: 'X' };
    p.components.push(pol, promo, era);
    const e = errors(p).filter((i) => /set by 5CAM/.test(i.message));
    expect(e.map((i) => `${i.componentId}:${i.field}`).sort()).toEqual([`${pol.id}:IconAtlasAchieved`, `${pol.id}:Strategy`, `${promo.id}:PediaEntry`].sort());
    // An era's Abbreviation is one format 5 accepted: a warning that it is not written.
    expect(validateProject(p).filter((i) => i.severity === 'warning' && /is not written/.test(i.message)).map((i) => `${i.componentId}:${i.field}`)).toEqual([`${era.id}:Abbreviation`]);
  });

  it('a civilization never writes one as an extra column, as every other kind', () => {
    const p = F.newProject('C', 'me');
    const civ = F.newCivilization('Atlantis');
    civ.columns = { ...civ.columns, SoundtrackTag: 'Russia', ArtStyleType: 'ARTSTYLE_GRECO_ROMAN', MapImage: 'X.dds' };
    p.components.push(civ);
    const sql = generateMod(p).files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');
    const update = sql.split('\n').find((l) => /UPDATE "?Civilizations"?/.test(l) && /SoundtrackTag/.test(l));
    expect(update).toBeDefined();
    expect(update).not.toMatch(/ArtStyleType|MapImage/);
  });
});

describe('warnings that name their item, once', () => {
  it('white-symbol warnings name the component and carry its id', () => {
    const { project, civ } = sampleProject();
    project.assets.push({ id: 'icon1', fileName: 'icon1.png', originalName: 'icon.png', width: 64, height: 64 });
    civ.assets = withAsset(civ.assets, 'icon', 'icon1');
    // Opaque art: the white symbol is traced from colour contrast.
    const img = new PNG({ width: 64, height: 64 });
    for (let i = 0; i < img.data.length; i += 4) img.data.set(((i / 4) % 64) < 32 ? [200, 0, 0, 255] : [0, 0, 200, 255], i);
    const result = buildMod(project, () => PNG.sync.write(img));
    const w = result.warnings.filter((x) => x.message.match(/^The white (?:civilization )?symbol/));
    expect(w.length).toBeGreaterThan(0);
    for (const x of w) {
      expect(x.componentId).toBe(civ.id);
      expect(x.message).toContain('“Atlantis”');
      expect(x.message).not.toContain('CivAtlantis__Alpha');
    }
  });

  it('"nowhere to build it" is reported once', () => {
    const p = F.newProject('I', 'me');
    const imp = F.newImprovement('Bare Farm');
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    p.components.push(imp);
    const all = [...validateProject(p), ...generateMod(p).warnings];
    expect(all.filter((i) => /nowhere to build it/.test(i.message))).toHaveLength(1);
  });

  it('a Type clash names the component to rename: the one not frozen', () => {
    const p = F.newProject('R', 'me');
    p.components.push(F.newUnit('Hawk'));
    const frozen = freezeDatabaseIds(p);
    const old = { ...frozen.components[0]!, name: 'Hawk Prime' };
    const fresh = F.newUnit('Hawk');
    // The new, unfrozen one is first in the list, so "the later one" would be wrong.
    const q = { ...frozen, components: [fresh, old] };
    const clash = errorText(q).find((m) => m.includes('UNIT_HAWK'))!;
    expect(clash).toContain('Rename “Hawk”.');
  });

  it('a trait free unit is a kind of unit (Traits.FreeUnit, format 9): no unit of another civilization to warn about', () => {
    // Until format 8 the box named a unit, and naming another civilization's unique unit warned that its class was given.
    // The box names the class now, as the game reads it: this civilization gets its own unit of that kind.
    const q = F.newProject('U', 'me');
    const [c] = civilizationStarter('Gamma Land');
    c.ext.ability.columns = { ...c.ext.ability.columns, FreeUnit: 'UNITCLASS_MUSKETMAN', FreeUnitPrereqTech: 'TECH_GUNPOWDER' };
    q.components.push(c);
    expect(validateProject(q).filter((i) => i.componentId === c.id && i.field === 'FreeUnit')).toEqual([]);
  });
});
