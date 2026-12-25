/**
 * The expansions and packs a mod needs, and what players without them get, tested against the real database
 * where it changes what is written.
 */
import { describe, expect, it } from 'vitest';
import { newBelief, newBuilding, newCivilization, newPolicy, newProject, newTweak, newUnit } from '../src/core/factory';
import { BNW_TABLES, packageNeeds, validateProject, validateProjectWithNeeds } from '../src/core/validate';
import { loadProject } from '../src/core/migrate';
import { catalogMethodsUsed } from '../src/core/methodCatalog';
import { typePackage } from '../src/core/schema/catalog';
import { everyChangeAreaProject, everyKindProject, everyTypedFieldProject, typedEdgeCasesProject } from './support/coverageProjects';
import { renderModinfo } from '../src/core/modinfo';
import { DLC_PACKAGES, packageByLabel, packagesForLabel, playersNeedWords, requiredPackages } from '../src/core/schema/packages';
import { DB_BELIEFS, DB_BUILDINGS, DB_CIVILIZATIONS, DB_IMPROVEMENTS, DB_UNITS } from '../src/core/schema/civ5db.generated';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { cliOutput } from './support/cli';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { generateMod } from '../src/core/generate';
import { childTableSpec } from '../src/core/schema/childTables';
import { componentTypeName, leaderTypeName } from '../src/core/ids';
import type { ModComponent, ModProject } from '../src/core/types';
import { realDb, rows, runOnRealDb } from './support/civ5dbReal';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Needed packages', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOn = (p: ModProject, c: ModComponent, field: string) => validateProject(p).filter((i) => i.componentId === c.id && i.field === field);

describe('None on the out-of-date technology and the late-start eras', () => {
  it('a unit based on the Swordsman can lose its out-of-date technology (written NULL)', () => {
    const u = newUnit('Legionary');
    u.row = { new: 'UNIT_SWORDSMAN' };
    u.columns = { ...u.columns, ObsoleteTech: null };
    const p = projectOf(u);
    expect(issuesOn(p, u, 'ObsoleteTech').map((i) => i.message)).toEqual([]);
    const db = runOnRealDb(p, /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts|UnitPromotions)$/);
    expect(rows(db, 'SELECT ObsoleteTech FROM Units WHERE Type = ?', componentTypeName('unit', u))).toEqual([{ ObsoleteTech: null }]);
    db.close();
  });

  it('a building based on the Forge can lose its out-of-date technology and both late-start eras', () => {
    const b = newBuilding('Smithy');
    b.row = { new: 'BUILDING_FORGE' };
    b.columns = { ...b.columns, ObsoleteTech: null, FreeStartEra: null, MaxStartEra: null };
    const p = projectOf(b);
    for (const f of ['ObsoleteTech', 'FreeStartEra', 'MaxStartEra']) expect(issuesOn(p, b, f)).toEqual([]);
    const db = runOnRealDb(p, /^(Buildings|BuildingClasses|Building_.*)$/);
    expect(rows(db, 'SELECT ObsoleteTech, FreeStartEra, MaxStartEra FROM Buildings WHERE Type = ?', componentTypeName('building', b))).toEqual([{ ObsoleteTech: null, FreeStartEra: null, MaxStartEra: null }]);
    db.close();
  });

  it('the 3D model still cannot be set to nothing (no game building has none; a game test first)', () => {
    const b = newBuilding('Smithy');
    b.columns = { ...b.columns, ArtDefineTag: null };
    expect(issuesOn(projectOf(b), b, 'ArtDefineTag').map((i) => i.severity)).toEqual(['error']);
  });
});

describe('borrowed art falls back to Greece and Alexander', () => {
  /** The art SQL of a civilization that looks like `civ`, run where the game's `missing` civilization and leader are absent. */
  const artAfter = (civ: string, missing?: { civ: string; leader: string }) => {
    const c = newCivilization('Atlantis');
    c.ext.borrowArtFromCiv = civ;
    // Its leader's music writes a sound table this small database does not have.
    c.ext.leaderMusic = 'NONE';
    const p = projectOf(c);
    const art = generateMod(p).files.find((f) => /Civ_.*_Art\.sql$/.test(f.path))!.content;
    const db = realDb(/^(Civilizations|Leaders)$/);
    const civType = componentTypeName('civilization', c);
    const leader = leaderTypeName(c);
    db.exec(`INSERT INTO Civilizations (Type) VALUES ('${civType}'); INSERT INTO Leaders (Type) VALUES ('${leader}');`);
    if (missing) db.exec(`DELETE FROM Civilizations WHERE Type = '${missing.civ}'; DELETE FROM Leaders WHERE Type = '${missing.leader}';`);
    db.exec(art);
    const out = { art, civ: rows(db, 'SELECT ArtDefineTag, ArtStyleType, MapImage, DawnOfManImage FROM Civilizations WHERE Type = ?', civType)[0], leader: rows(db, 'SELECT ArtDefineTag FROM Leaders WHERE Type = ?', leader)[0] };
    db.close();
    return out;
  };
  const greece = () => {
    const db = realDb(/^(Civilizations|Leaders)$/);
    const out = { civ: rows(db, "SELECT ArtDefineTag, ArtStyleType, MapImage, DawnOfManImage FROM Civilizations WHERE Type = 'CIVILIZATION_GREECE'")[0], leader: rows(db, "SELECT ArtDefineTag FROM Leaders WHERE Type = 'LEADER_ALEXANDER'")[0] };
    db.close();
    return out;
  };

  it('a civilization of a downloadable pack the player lacks gives Greek art, never nothing', () => {
    const { art, civ, leader } = artAfter('CIVILIZATION_INCA', { civ: 'CIVILIZATION_INCA', leader: 'LEADER_PACHACUTI' });
    expect(art).toContain("COALESCE(NULLIF((SELECT ArtDefineTag FROM Civilizations WHERE Type = 'CIVILIZATION_INCA'), ''), (SELECT ArtDefineTag FROM Civilizations WHERE Type = 'CIVILIZATION_GREECE'))");
    expect(art).toContain("COALESCE(NULLIF((SELECT ArtDefineTag FROM Leaders WHERE Type = 'LEADER_PACHACUTI'), ''), (SELECT ArtDefineTag FROM Leaders WHERE Type = 'LEADER_ALEXANDER'))");
    expect(civ).toEqual(greece().civ);
    expect(leader).toEqual(greece().leader);
    expect(civ!.ArtDefineTag).not.toBeNull();
    expect(leader!.ArtDefineTag).not.toBeNull();
  });

  it('with the pack, its own art', () => {
    const { civ } = artAfter('CIVILIZATION_INCA');
    const db = realDb(/^Civilizations$/);
    expect(civ).toEqual(rows(db, "SELECT ArtDefineTag, ArtStyleType, MapImage, DawnOfManImage FROM Civilizations WHERE Type = 'CIVILIZATION_INCA'")[0]);
    db.close();
  });

  it("a base game civilization is borrowed plainly (it always exists)", () => {
    const { art } = artAfter('CIVILIZATION_ROME');
    expect(art).not.toContain('COALESCE');
  });
});

describe('culture and faith for every few citizens give nothing', () => {
  it('a row of culture or faith is a warning saying so; science is not', () => {
    const b = newBuilding('Reading Room');
    b.lists = {
      Building_YieldChangesPerPop: {
        added: [
          { YieldType: 'YIELD_CULTURE', Yield: 50 },
          { YieldType: 'YIELD_FAITH', Yield: 50 },
          { YieldType: 'YIELD_SCIENCE', Yield: 50 },
        ],
      },
    };
    const found = issuesOn(projectOf(b), b, 'Building_YieldChangesPerPop');
    expect(found.map((i) => i.severity)).toEqual(['warning', 'warning']);
    for (const i of found) expect(i.message).toMatch(/culture and faith in this list give nothing/);
  });

  it('the list offers only food, production, gold and science', () => {
    const yields = childTableSpec('Building_YieldChangesPerPop')!.columns.find((c) => c.column === 'YieldType')!;
    expect((yields.ref?.options ?? []).map((o) => o.value)).toEqual(['YIELD_FOOD', 'YIELD_PRODUCTION', 'YIELD_GOLD', 'YIELD_SCIENCE']);
  });
});


describe('what players need', () => {
  const civ = (fill: (c: ReturnType<typeof newCivilization>) => void = () => {}) => {
    const c = newCivilization('Atlantis');
    c.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
    fill(c);
    return c;
  };
  /** The needs of the mod's items (the standing one, that the app writes Brave New World's tables, is tested apart). */
  const needsOf = (p: ModProject) =>
    Object.fromEntries(
      packageNeeds(p)
        .map((n) => [n.package.id, n.reasons.filter((r) => r.componentId !== null).map((r) => `${r.words} @${r.field ?? ''}`)] as const)
        .filter(([, reasons]) => reasons.length > 0)
    );
  const deps = (p: ModProject) => {
    const modinfo = renderModinfo({ properties: p.properties, files: [], updateDatabase: [], packages: requiredPackages(p.properties, packageNeeds(p)).map((x) => x.guid) });
    return /<Dependencies>([\s\S]*?)<\/Dependencies>/.exec(modinfo)?.[1]?.match(/id="[^"]+"/g) ?? [];
  };
  const id = (pkg: string) => `id="${DLC_PACKAGES.find((x) => x.id === pkg)!.guid}"`;

  describe('every source of a need, each with where it is', () => {
    it('a civilization’s looks and leader scene', () => {
      const p = projectOf(
        civ((c) => {
          c.ext.borrowArtFromCiv = 'CIVILIZATION_INCA';
          c.ext.borrowSceneFromLeader = 'LEADER_WILLIAM';
        })
      );
      expect(needsOf(p)).toEqual({ godsAndKings: ['Atlantis: its leader scene (Netherlands) @ext.borrowSceneFromLeader'], spainInca: ['Atlantis: its looks (Inca) @ext.borrowArtFromCiv'] });
    });

    it('a base to copy, a list row, a change to the game’s own and an ability’s setting', () => {
      const u = newUnit('Sea Lord');
      u.row = { new: 'UNIT_GREAT_ADMIRAL' };
      const b = newBuilding('Holy Foundry');
      b.lists = { Building_FreeUnits: { added: [{ UnitType: 'UNIT_INQUISITOR', NumUnits: 1 }] } };
      const t = newTweak('Zeus changes');
      t.area = 'building';
      t.row = { existing: 'BUILDING_STATUE_ZEUS' };
      t.columns = { Cost: 200 };
      const c = civ((x) => {
        x.ext.ability.columns = { FreeBuilding: 'BUILDING_MAUSOLEUM_HALICARNASSUS' };
      });
      expect(needsOf(projectOf(u, b, t, c))).toEqual({
        // Gods & Kings' shared content and the Statue of Zeus are shipped by Brave New World too, which the mod requires.
        braveNewWorld: [
          'Sea Lord: its base unit (Great Admiral) @row',
          'Holy Foundry: Free units when finished: Inquisitor @Building_FreeUnits',
          'Zeus changes: the building it changes (Statue of Zeus) @row',
        ],
        wonders: ['Atlantis: “Free building in every city”: Mausoleum of Halicarnassus @FreeBuilding'],
      });
    });

    it('nothing of a package: no need', () => {
      expect(needsOf(projectOf(civ()))).toEqual({});
    });
  });

  describe('the choice per package', () => {
    const inca = () => projectOf(civ((c) => (c.ext.borrowArtFromCiv = 'CIVILIZATION_INCA')));

    it('Automatic: required when something needs it, with no warning', () => {
      const p = inca();
      expect(deps(p)).toEqual([id('braveNewWorld'), id('spainInca')]);
      expect(validateProject(p).filter((i) => /Spain/.test(i.message))).toEqual([]);
    });

    it('Always require: required though nothing needs it', () => {
      const p = projectOf(civ());
      p.properties.packages = { ...p.properties.packages, korea: 'require' };
      expect(deps(p)).toEqual([id('braveNewWorld'), id('korea')]);
    });

    it('Don’t require: never required, and the warning says the choice and what players without it get', () => {
      const p = inca();
      p.properties.packages = { braveNewWorld: 'dontRequire', spainInca: 'dontRequire' };
      expect(deps(p)).toEqual([]);
      const said = validateProject(p).filter((i) => /Spain and Inca/.test(i.message));
      expect(said.map((i) => [i.severity, i.field, i.message])).toEqual([
        [
          'warning',
          'ext.borrowArtFromCiv',
          '“Atlantis”: its looks (Inca) comes with Spain and Inca, which you chose not to require (Mod properties, What players need): for players without it, it looks like Greece instead. Choose Automatic there to require it, or base it on something that needs no expansion or pack.',
        ],
      ]);
    });

    it('a rule typed under the other mods that the mod needs a pack counts as Always require, with no warning, written once', () => {
      const p = inca();
      p.properties.packages = { braveNewWorld: 'require', spainInca: 'dontRequire' };
      p.properties.modRelationships = [{ relation: 'dependency', target: 'dlc', id: '{b685d5de-7cca-4e75-81b4-2f60754e6330}' }];
      expect(validateProject(p).filter((i) => /Spain|Inca/.test(i.message))).toEqual([]);
      expect(deps(p)).toEqual([id('braveNewWorld'), id('spainInca')]);
    });
  });

  it('the words for what players need', () => {
    const p = projectOf(civ((c) => (c.ext.borrowArtFromCiv = 'CIVILIZATION_INCA')));
    expect(playersNeedWords(p.properties, packageNeeds(p))).toBe('Civilization V with Brave New World, Spain and Inca');
    p.properties.packages = { braveNewWorld: 'dontRequire' };
    p.components = [];
    expect(playersNeedWords(p.properties, packageNeeds(p))).toBe('Civilization V (no expansion or pack)');
  });

  it('the package table: every pack the game data names is in it, with the GUID its .Civ5Pkg gives', () => {
    const labels = new Set([...DB_UNITS, ...DB_BUILDINGS, ...DB_CIVILIZATIONS, ...DB_IMPROVEMENTS, ...DB_BELIEFS].map((x) => x.requiresPackage).filter((x): x is string => !!x));
    expect([...labels].filter((l) => packagesForLabel(l).length === 0)).toEqual([]);
    expect(packagesForLabel('Gods & Kings or Brave New World expansion').map((x) => x.id)).toEqual(['braveNewWorld', 'godsAndKings']);
    // The civilization packs' GUIDs, as the database generator reads them from Civilizations.PackageID (no hyphens).
    const generator = readFileSync(join(__dirname, '../tools/generate-civ5db.mjs'), 'utf8');
    for (const pkg of DLC_PACKAGES.filter((x) => x.kind !== 'wondersPack')) {
      const key = pkg.guid.replace(/-/g, '').toUpperCase();
      expect(generator, pkg.name).toMatch(new RegExp(`'?${key}'?: '${pkg.label}'`));
    }
    expect(packageByLabel('Wonders of the Ancient World DLC')?.guid).toBe('BBB0D085-A0B1-4475-B007-3E549CF3ADC3'); // Assets/DLC/DLC_06/AncientWonders.Civ5Pkg
  });
});

describe('what needs a pack, read from the game’s own files', () => {
  const civ = (fill: (c: ReturnType<typeof newCivilization>) => void = () => {}) => {
    const c = newCivilization('Atlantis');
    c.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
    fill(c);
    return c;
  };
  /** The packages the mod's items need (the standing Brave New World one aside). */
  const ids = (p: ModProject) => packageNeeds(p).filter((n) => n.reasons.some((r) => r.componentId !== null)).map((n) => n.package.id);
  const unit = (fill: (u: ReturnType<typeof newUnit>) => void) => {
    const u = newUnit('Haka Warrior');
    u.row = { new: 'UNIT_WARRIOR' };
    fill(u);
    return u;
  };

  it('Brave New World ships Ethiopia and the Statue of Zeus too: they need it, not Gods and Kings or the wonders pack', () => {
    expect(ids(projectOf(civ((c) => (c.ext.borrowArtFromCiv = 'CIVILIZATION_ETHIOPIA'))))).toEqual(['braveNewWorld']);
    const zeus = newBuilding('Zeus copy');
    zeus.row = { new: 'BUILDING_STATUE_ZEUS' };
    const p = projectOf(zeus);
    expect(ids(p)).toEqual(['braveNewWorld']);
    // With Brave New World turned off, the wonders pack (still Automatic) takes the reason.
    p.properties.packages = { braveNewWorld: 'dontRequire' };
    expect(ids(p)).toEqual(['wonders']);
    // Spain: Gods and Kings ships it too (it is the Spain and Inca pack's otherwise).
    expect(ids(projectOf(civ((c) => (c.ext.borrowArtFromCiv = 'CIVILIZATION_SPAIN'))))).toEqual(['godsAndKings']);
  });

  it('an improvement, a build, a promotion, a religion and a Great Work need their pack', () => {
    const moai = civ((c) => {
      c.ext.ability.columns = { CombatBonusImprovement: 'IMPROVEMENT_MOAI' };
    });
    expect(ids(projectOf(moai))).toEqual(['polynesia']);
    const polder = civ((c) => {
      c.lists = { ...c.lists, Trait_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_POLDER', YieldType: 'YIELD_GOLD', Yield: 1 }] } };
    });
    expect(ids(projectOf(polder))).toEqual(['godsAndKings']);
    expect(ids(projectOf(unit((u) => (u.lists = { Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_HAKA_WAR_DANCE' }] } }))))).toEqual(['polynesia']);
    const delver = newUnit('Delver');
    delver.row = { new: 'UNIT_WORKER' };
    delver.lists = { Unit_Builds: { added: [{ BuildType: 'BUILD_MOAI' }] } };
    expect(ids(projectOf(delver))).toEqual(['polynesia']);
    const b = newBelief('Terraces');
    b.lists = { Belief_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_TERRACE_FARM', YieldType: 'YIELD_FAITH', Yield: 1 }] } };
    // (A belief's own base is Gods and Kings' or Brave New World's.)
    expect(ids(projectOf(b))).toEqual(['braveNewWorld', 'spainInca']);
    // A religion is Gods and Kings' or Brave New World's: with Brave New World turned off, Gods and Kings.
    const p = projectOf(civ((c) => (c.lists = { ...c.lists, Civilization_Religions: { added: [{ ReligionType: 'RELIGION_ISLAM' }] } })));
    expect(ids(p)).toEqual(['braveNewWorld']);
    p.properties.packages = { braveNewWorld: 'dontRequire' };
    expect(ids(p)).toEqual(['godsAndKings']);
    // The lookup every list and setting uses, for kinds with no list here yet (a Great Work, a religion's own).
    expect(typePackage('GreatWorks', 'GREAT_WORK_AENEID')?.pkg).toBe('Brave New World expansion');
    expect(typePackage('Religions', 'RELIGION_ISLAM')).toEqual({ label: 'Islam', pkg: 'Gods & Kings or Brave New World expansion' });
    expect(typePackage('Improvements', 'IMPROVEMENT_FARM')).toBeUndefined();
  });

  it('a change to a pack’s leader or promotion needs the pack', () => {
    const leader = newTweak('Kamehameha changes');
    leader.area = 'leader';
    leader.row = { existing: 'LEADER_KAMEHAMEHA' };
    leader.columns = { VictoryCompetitiveness: 5 };
    expect(ids(projectOf(leader))).toEqual(['polynesia']);
    const promo = newTweak('Haka changes');
    promo.area = 'promotion';
    promo.row = { existing: 'PROMOTION_HAKA_WAR_DANCE' };
    promo.columns = { CombatPercent: 5 };
    expect(ids(projectOf(promo))).toEqual(['polynesia']);
  });

  it('every warning with every pack turned off is a reason, and every reason of an item a warning', () => {
    for (const make of [everyChangeAreaProject, everyKindProject, everyTypedFieldProject, typedEdgeCasesProject]) {
      const p = make();
      p.properties.packages = Object.fromEntries(DLC_PACKAGES.map((x) => [x.id, 'dontRequire' as const]));
      p.properties.modRelationships = [];
      const { issues, needs } = validateProjectWithNeeds(p);
      const key = (c: string | null, f?: string) => `${c}@${f ?? ''}`;
      const warned = issues.filter((i) => /comes with/.test(i.message)).map((i) => key(i.componentId, i.field)).sort();
      const reasons = needs.flatMap((n) => n.reasons.filter((r) => r.componentId !== null).map((r) => key(r.componentId, r.field))).sort();
      expect(warned).toEqual(reasons);
    }
  });
});

describe('Brave New World, GUIDs, version ranges', () => {
  it('Automatic always requires Brave New World, as the app writes its tables; turned off, a plain warning', () => {
    const p = projectOf();
    p.properties.packages = {};
    expect(requiredPackages(p.properties, packageNeeds(p)).map((x) => x.id)).toEqual(['braveNewWorld']);
    expect(packageNeeds(p)[0]!.reasons).toEqual([{ componentId: null, words: BNW_TABLES }]);
    p.properties.packages = { braveNewWorld: 'dontRequire' };
    const said = validateProject(p).filter((i) => i.field === 'packages.braveNewWorld');
    expect(said.map((i) => [i.severity, i.componentId])).toEqual([['warning', null]]);
    expect(said[0]!.message).toMatch(/may not load/);
  });

  it('a format-11 file with no choices requires Brave New World; one still holding a tick box is refused', () => {
    const p = projectOf();
    const raw = JSON.parse(JSON.stringify(p)) as { properties: Record<string, unknown> };
    delete raw.properties.packages;
    const loaded = loadProject(raw);
    expect(requiredPackages(loaded.properties, packageNeeds(loaded)).map((x) => x.id)).toEqual(['braveNewWorld']);
    const stale = JSON.parse(JSON.stringify(p)) as { properties: Record<string, unknown> };
    stale.properties.requiresBraveNewWorld = true;
    expect(() => loadProject(stale)).toThrow(/says in two ways which expansions the mod needs.*delete properties\.requires/);
  });

  it('each pack’s id is written as its .Civ5Pkg spells it; a typed rule’s version range is kept on its line', () => {
    const p = projectOf();
    p.properties.packages = { braveNewWorld: 'require', korea: 'require', godsAndKings: 'require' };
    const modinfo = renderModinfo({ properties: p.properties, files: [], updateDatabase: [], packages: requiredPackages(p.properties, packageNeeds(p)).map((x) => x.guid) });
    expect(modinfo).toContain('<Dlc id="0E3751A1-F840-4e1b-9706-519BF484E59D" minversion="0" maxversion="999" />');
    expect(modinfo).toContain('<Dlc id="112C22B2-5308-42b6-B734-171CCAB3037B" minversion="0" maxversion="999" />');
    // A format-10 rule for Korea with a range stays a rule, counts as Always require, and its range is written.
    const v10 = JSON.parse(readFileSync(join(__dirname, 'fixtures/format-history/v10.5cam.json'), 'utf8')) as { properties: Record<string, unknown>; components: unknown[] };
    v10.properties.modRelationships = [{ relation: 'dependency', target: 'dlc', id: '112c22b2-5308-42B6-b734-171ccab3037b', minVersion: 2, maxVersion: 5 }];
    v10.components = [];
    const changed: string[] = [];
    const q = loadProject(v10, [], changed);
    expect(q.properties.modRelationships).toHaveLength(1);
    expect(changed).toEqual([]);
    const deps = renderModinfo({ properties: q.properties, files: [], updateDatabase: [], packages: requiredPackages(q.properties, packageNeeds(q)).map((x) => x.guid) });
    expect(deps).toContain('<Dlc id="112C22B2-5308-42b6-B734-171CCAB3037B" minversion="2" maxversion="5" />');
    expect(deps.match(/112C22B2/gi)).toHaveLength(1);
  });

  it('the method catalogue counts the packs Automatic requires too', () => {
    const c = newCivilization('Atlantis');
    c.ext.borrowArtFromCiv = 'CIVILIZATION_INCA';
    const p = projectOf(c);
    p.properties.packages = {};
    expect(catalogMethodsUsed(p).find((m) => m.id === 'modinfo.expansion_dependencies')?.rows).toBe(2);
  });
});

describe('unique buildings of another kind, buildings given in every city', () => {
  it('a civilization change’s unique building of another kind than it replaces warns; of that kind it does not', () => {
    const t = newTweak('Arabia changes');
    t.area = 'civilization';
    t.row = { existing: 'CIVILIZATION_ARABIA' };
    t.lists = { Civilization_BuildingClassOverrides: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET', BuildingType: 'BUILDING_STONE_WORKS' }] } };
    const said = validateProject(projectOf(t)).filter((i) => i.componentId === t.id && /not of the kind it replaces/.test(i.message));
    expect(said.map((i) => i.severity)).toEqual(['warning']);
    expect(said[0]!.message).toContain('Stone Works is not of the kind it replaces (Market)');
    t.lists = { Civilization_BuildingClassOverrides: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET', BuildingType: 'BUILDING_BAZAAR' }] } };
    expect(validateProject(projectOf(t)).filter((i) => /not of the kind it replaces/.test(i.message))).toEqual([]);
  });

  it('a building given in conquered cities, or by the ability in every city, is not said to wait for its technology', () => {
    const hall = newBuilding('Tholos');
    hall.row = { new: 'BUILDING_MARKET' };
    hall.ext.availability = { mode: 'everyone' };
    const policy = newPolicy('Granaries');
    policy.columns = { FreeBuildingOnConquest: componentTypeName('building', hall) };
    const c = newCivilization('Atlantis');
    c.ext.ability.columns = { FreeBuilding: componentTypeName('building', hall) };
    const said = validateProject(projectOf(hall, policy, c)).filter((i) => /researched first/.test(i.message));
    expect(said).toEqual([]);
  });

  it('a change to a game unit or building may set its out-of-date technology and late-start era to nothing', () => {
    const u = newTweak('Swordsman changes');
    u.area = 'unit';
    u.row = { existing: 'UNIT_SWORDSMAN' };
    u.columns = { ObsoleteTech: null };
    const b = newTweak('Forge changes');
    b.area = 'building';
    b.row = { existing: 'BUILDING_FORGE' };
    b.columns = { ObsoleteTech: null, FreeStartEra: null };
    const p = projectOf(u, b);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
  });
});

describe('the package data and Spain', () => {
  const tsv = readFileSync(join(__dirname, '../docs/reference/civ5db/PackageTypes.tsv'), 'utf8');
  const rowsOf = (text: string) => text.split('\n').filter((l) => l && !l.startsWith('#'));

  it('a Type only a file Brave New World replaces defines is left out; one Brave New World defines elsewhere keeps both', () => {
    expect(tsv).not.toMatch(/^MINOR_CIV_JAKARTA\t/m);
    expect(tsv).toMatch(/^RESOURCE_CITRUS\tBrave New World expansion\|Gods & Kings expansion$/m);
    // Sorted by plain character order (BUILDING_ before BUILD_, as "I" < "_").
    const types = rowsOf(tsv).map((l) => l.split('\t')[0]!);
    expect(types).toEqual([...types].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  it('the labels the game’s files changed are pinned, the four pantheons Brave New World’s alone', () => {
    const pinned = rowsOf(readFileSync(join(__dirname, '../docs/reference/civ5db/PackageLabelChanges.tsv'), 'utf8'));
    expect(pinned).toHaveLength(14);
    for (const b of ['BELIEF_TEARS_OF_GODS', 'BELIEF_EARTH_MOTHER', 'BELIEF_GOD_KING', 'BELIEF_SUN_GOD']) {
      expect(DB_BELIEFS.find((x) => x.type === b)?.requiresPackage, b).toBe('Brave New World expansion');
    }
    expect(pinned).toContain('CIVILIZATION_SPAIN\tSpain & Inca DLC\tGods & Kings expansion or Spain & Inca DLC');
  });

  it('the extraction tool refuses a folder with no Gameplay/XML, a deleted Type, and skips its check with no game', () => {
    const tool = join(__dirname, '../tools/extract-civ5-packages.mjs');
    const dir = mkdtempSync(join(tmpdir(), '5cam-assets-'));
    try {
      expect(spawnSync(process.execPath, [tool, dir, '--check'], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).status).toBe(1);
      // A pack that deletes a Type an expansion defines: refused (--check, so nothing is written).
      const write = (path: string, text: string) => {
        mkdirSync(join(dir, path, '..'), { recursive: true });
        writeFileSync(join(dir, path), text);
      };
      write('Gameplay/XML/Base.xml', '<GameData/>');
      write('DLC/Expansion2/Expansion2.Civ5Pkg', '<Mod><Priority>200</Priority></Mod>');
      write('DLC/Expansion2/Gameplay/XML/Units.xml', '<GameData><Units><Row><Type>UNIT_INQUISITOR</Type></Row></Units></GameData>');
      write('DLC/DLC_01/Gameplay/XML/Gone.xml', '<GameData><Units><Delete Type="UNIT_INQUISITOR"/></Units></GameData>');
      const refused = spawnSync(process.execPath, [tool, dir, '--check'], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
      expect(refused.status).not.toBe(0);
      expect(refused.stderr).toMatch(/deletes UNIT_INQUISITOR/);
      const skipped = cliOutput([tool, '--check-if-installed'], { PATH: process.env.PATH, HOME: dir });
      expect(skipped).toMatch(/not checked: no Civilization V found/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Spain: Gods and Kings or the Spain and Inca pack; the reason names the other, and requiring the pack instead is clean', () => {
    const c = newCivilization('Atlantis');
    c.ext.borrowArtFromCiv = 'CIVILIZATION_SPAIN';
    const p = projectOf(c);
    const reason = packageNeeds(p).find((n) => n.package.id === 'godsAndKings')!.reasons[0]!;
    expect(reason.words).toBe('Atlantis: its looks (Spain) (or Spain and Inca: choose Always require there instead)');
    expect(reason.instead).toEqual(['spainInca']);
    p.properties.packages = { braveNewWorld: 'require', godsAndKings: 'dontRequire', spainInca: 'require' };
    expect(requiredPackages(p.properties, packageNeeds(p)).map((x) => x.id)).toEqual(['braveNewWorld', 'spainInca']);
    expect(validateProject(p).filter((i) => /comes with|Spain/.test(i.message))).toEqual([]);
  });
});
