/**
 * Validation, identity, emitting and loading.
 */
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import {
  newBelief,
  newBuilding,
  newCivilization,
  newImprovement,
  newPolicy,
  newProject,
  newPromotion,
  newTechnology,
  newTweak,
  newUnit,
} from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import { renderGameDataXml } from '../src/core/emit/xml';
import { renderModinfo } from '../src/core/modinfo';
import { inspectModinfo } from '../src/core/inspect';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import type { ModComponent, ModProject, ValidationIssue } from '../src/core/types';
import { flagEdit, freeUnitsEdit, keyedYieldEdit, namesEdit, pickEdit } from './support/lists';
import { withAsset } from '../src/core/types';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('Identity', 'Tester');
  p.properties.typePrefix = 'AV';
  p.components.push(...components);
  return p;
}
const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error');
const warnings = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'warning');
const has = (issues: ValidationIssue[], re: RegExp) => issues.some((i) => re.test(i.message));
const civ = (name: string) => {
  const c = newCivilization(name);
  c.ext.leader.name = `${name} Leader`;
  c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) };
  c.lists = { ...c.lists, Civilization_SpyNames: namesEdit('SpyName', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']) };
  return c;
};

describe('a new Type equal to a base-game Type', () => {
  it('is an error, because the game rejects the row and the rest of the file', () => {
    const u = newUnit('Warrior');
    const p = project(u);
    p.properties.typePrefix = '';
    const e = errors(p).find((i) => i.message.includes('UNIT_WARRIOR'));
    expect(e).toBeDefined();
    expect(e!.field).toBe('name');

    // The game's Type column is unique: replay the generated clone against one.
    const sql = generateMod(p).files.find((f) => f.path === 'SQL/Unit_Warrior.sql')!.content;
    const clone = sql.split('\n').filter((l) => /Units_5CAM_Clone|^INSERT INTO Units SELECT/.test(l)).slice(0, 5).join('\n');
    const db = new DatabaseSync(':memory:');
    const cols = DB_TABLE_COLUMNS.Units!.map((c) => (c === 'Type' ? '"Type" TEXT UNIQUE' : `"${c}"`));
    db.exec(`CREATE TABLE Units (${cols.join(', ')});`);
    db.prepare('INSERT INTO Units ("ID", "Type") VALUES (1, ?), (2, ?)').run('UNIT_WARRIOR', u.row.new);
    expect(() => db.exec(clone)).toThrow(/UNIQUE/);
  });
});

describe('every Type a component mints is checked against the base game', () => {
  it('covers leaders, player colours, unit classes and build actions', () => {
    const c = civ('Black');
    c.ext.leader.name = 'Alexander';
    const unit = newUnit('Foreignlegion');
    unit.ext.availability = { mode: 'everyone' };
    const imp = newImprovement('Road');
    const p = project(c, unit, imp);
    p.properties.typePrefix = '';
    const e = errors(p);
    expect(has(e, /its leader would have a game name the base game already uses \(Modders: LEADER_ALEXANDER\)/)).toBe(true);
    expect(has(e, /the base game already uses \(Modders: PLAYERCOLOR_BLACK\)/)).toBe(true);
    expect(has(e, /its unit class would have a game name the base game already uses \(Modders: UNITCLASS_FOREIGNLEGION\)/)).toBe(true);
    expect(has(e, /its build action would have a game name the base game already uses \(Modders: BUILD_ROAD\)/)).toBe(true);
    expect(e.find((i) => i.message.includes('LEADER_ALEXANDER'))!.field).toBe('ext.leader.name');
  });
});

describe('output files never collide', () => {
  const foldedPaths = (p: ModProject) => {
    const g = generateMod(p);
    return [
      ...g.files.map((f) => f.path),
      ...g.iconJobs.flatMap((j) => j.sizes.map((s) => `Art/${j.fileBase}_${s}.dds`)),
      ...g.imageJobs.map((j) => `Art/${j.fileName}`),
    ].map((x) => x.toLowerCase());
  };

  it('names files from the frozen Type, so names that differ only in spacing stay apart', () => {
    const a = newBuilding('Iron Works');
    const b = newBuilding('IronWorks');
    const hawk = newUnit('Hawk');
    hawk.assets = withAsset(hawk.assets, 'icon', 'icon');
    const hawkFlag = newUnit('Hawk Flag');
    hawkFlag.assets = withAsset(hawkFlag.assets, 'icon', 'icon');
    const c1 = civ('Foo');
    const c2 = civ('Foo Alpha');
    c1.ext.leader.name = 'Bar Baz';
    c2.ext.leader.name = 'BarBaz';
    const p = project(a, b, hawk, hawkFlag, c1, c2);
    p.assets.push({ id: 'icon', fileName: 'icon.png', originalName: 'icon.png', width: 256, height: 256 });
    const paths = foldedPaths(p);
    expect(new Set(paths).size).toBe(paths.length);
    expect(errors(p)).toEqual([]);
  });

  it('keeps a renamed component in its old files', () => {
    const b = newBuilding('Smithy');
    b.dbName = 'SMITHY';
    b.name = 'Forge';
    expect(generateMod(project(b)).files.some((f) => f.path === 'SQL/Building_Smithy.sql')).toBe(true);
  });
});

describe('text keys never silently overwrite each other', () => {
  it('is an error naming both components', () => {
    const a = newBuilding('Smithy');
    const b = newBuilding('Smithy Help'); // its name key is Smithy's help key
    const e = errors(project(a, b)).find((i) => i.message.includes('TXT_KEY_BUILDING_AV_SMITHY_HELP'));
    expect(e).toBeDefined();
    expect(e!.message).toContain('“Smithy Help” and “Smithy”');
    expect(e!.componentId).toBe(b.id);
  });
});

describe('derived atlas names', () => {
  it('a civ named "Centauri Alpha" does not share the alpha atlas of "Centauri"', () => {
    const p = project(civ('Centauri'), civ('Centauri Alpha'));
    const atlases = generateMod(p).iconJobs.map((j) => j.atlas);
    expect(new Set(atlases).size).toBe(atlases.length);
    expect(atlases).toContain('ATLAS_CIVILIZATION_AV_CENTAURI__ALPHA');
    expect(errors(p)).toEqual([]);
  });
});

describe('XML-safe text', () => {
  it('keeps comments closed and drops characters XML cannot hold', () => {
    const xml = renderGameDataXml([{ name: 'T', rows: [{ Text: 'a\u0001b' }] }], 'Civ -- name-');
    const comment = xml.split('\n')[1]!;
    expect(comment.slice(4, -3)).not.toContain('--');
    expect(comment.endsWith('- -->') || !comment.slice(4, -4).endsWith('-')).toBe(true);
    expect(xml).toContain('<Text>ab</Text>');
  });

  it('refuses a line break in a name (one check for every text, validate/characters.ts)', () => {
    const u = newUnit('Line\nBreak');
    const e = errors(project(u)).find((i) => i.componentId === u.id && /, at character 5, has a line break .*which a name cannot have/.test(i.message));
    expect(e?.field).toBe('name');
  });
});

describe('mod GUID', () => {
  it('must look like a GUID and is escaped in the .modinfo', () => {
    const p = project();
    p.properties.guid = 'abc" evil="1';
    expect(errors(p).find((i) => /The mod id .* is damaged/.test(i.message))?.field).toBe('guid');
    const modinfo = renderModinfo({ properties: p.properties, files: [], updateDatabase: [] });
    expect(modinfo).toContain('<Mod id="abc&quot; evil=&quot;1"');
  });
});

describe('advanced columns cannot rewrite identity or managed columns', () => {
  it('refuses Type on a unit, Description on a cloned promotion, and checks civ columns', () => {
    const u = newUnit('Lancer');
    u.columns = { ...u.columns, Type: 'UNIT_HIJACK' };
    const promo = newPromotion('Keen');
    promo.columns = { Description: 'TXT_KEY_X', Type: 'PROMOTION_HIJACK' };
    const c = civ('Atlantis');
    c.columns = { ...c.columns, NotAColumn: 1 };
    const e = errors(project(u, promo, c));
    expect(e.find((i) => i.componentId === u.id && /tells it apart from everything else/.test(i.message))?.field).toBe('Type');
    expect(e.some((i) => i.componentId === promo.id && /\(Modders: Description\) is set by 5CAM/.test(i.message))).toBe(true);
    expect(e.some((i) => i.componentId === c.id && /a setting the game does not have \(Modders: Civilizations\.NotAColumn\)/.test(i.message))).toBe(true);
    // Even before validation, a cloned change cannot replace the new row's Type.
    const sql = generateMod(project(promo)).files.find((f) => f.path.startsWith('SQL/Promotion_'))!.content;
    expect(sql).not.toContain('PROMOTION_HIJACK');
  });
});

describe('keyed-yield amounts', () => {
  it('must be whole numbers', () => {
    const b = newBuilding('Mill');
    b.lists = { ...b.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_FOOD', amount: 2.5 }]) };
    const t = newTweak('Tweak');
    t.area = 'building';
    t.row = { existing: 'BUILDING_LIBRARY' };
    t.lists = { Building_TerrainYieldChanges: { added: [{ TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_FOOD', Yield: 1.5 }] } };
    const e = errors(project(b, t));
    // Lists in both modes (a change's since format 7, a new building's since format 8): every list's number check.
    expect(e.some((i) => i.componentId === b.id && /must be a whole number, but it is 2.5/.test(i.message))).toBe(true);
    expect(e.some((i) => i.componentId === t.id && /must be a whole number, but it is 1.5/.test(i.message))).toBe(true);
  });
});

describe('unique-item civilization link', () => {
  it('must point at a civilization in the project', () => {
    const u = newUnit('Ghost');
    u.ext.availability = { mode: 'unique', civilizationComponentId: 'gone' };
    expect(errors(project(u)).find((i) => /no longer in this mod/.test(i.message))?.field).toBe('ext.availability');
  });
});

describe('technology tree', () => {
  it('rejects prerequisite loops, including a tech that needs itself', () => {
    const a = newTechnology('Alpha Tech');
    const b = newTechnology('Beta Tech');
    a.lists = { ...a.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_AV_BETA_TECH']) };
    b.lists = { ...b.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_AV_ALPHA_TECH']) };
    const self = newTechnology('Ouroboros');
    self.lists = { ...self.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_AV_OUROBOROS']) };
    const e = errors(project(a, b, self));
    expect(has(e, /in Requires closes a loop/)).toBe(true);
    expect(has(e, /“Ouroboros”: it requires itself/)).toBe(true);
  });

  it('checks grid squares, columns and eras', () => {
    const t = newTechnology('Late Farming');
    t.columns = { ...t.columns, Era: 'ERA_ANCIENT' };
    t.columns = { ...t.columns, GridX: 0 };
    t.columns = { ...t.columns, GridY: 5 }; // Agriculture's square
    t.lists = { Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_POTTERY']) }; // column 1, right of this one
    const frac = newTechnology('Fraction');
    frac.columns = { ...frac.columns, GridX: 2.5 };
    const w = warnings(project(t, frac));
    expect(has(w, /square in the tree \(column 0, row 5\) is taken by Agriculture/)).toBe(true);
    expect(has(w, /Pottery, which it requires, is in column 1, not to the left/)).toBe(true);
    expect(errors(project(t, frac)).find((i) => i.componentId === frac.id)?.field).toBe('GridX');
  });
});

describe('loading old and merged files', () => {
  it('fills a sparse v1 civilization before migrating', () => {
    const p = JSON.parse(JSON.stringify(project()));
    p.formatVersion = 1;
    p.components.push({ id: 'c1', kind: 'civilization', name: 'Sparse' });
    p.components.push({ id: 'c2', kind: 'civilization', name: 'Partial', trait: { name: 'Odd' } });
    const loaded = loadProject(p);
    expect(loaded.components).toHaveLength(2);
    expect(() => validateProject(loaded)).not.toThrow();
  });

  it('refuses two components sharing one id', () => {
    const p = JSON.parse(JSON.stringify(project(newUnit('One'), newUnit('Two'))));
    p.components[1].id = p.components[0].id;
    expect(() => loadProject(p)).toThrow(/“One” and “Two” have the same hidden number/);
  });
});

describe('unit and building stats', () => {
  it('must be whole numbers in range', () => {
    const u = newUnit('Broken');
    u.columns = { ...u.columns, Cost: Number.NaN };
    u.columns = { ...u.columns, Moves: 0 };
    const b = newBuilding('Cheap');
    b.columns = { ...b.columns, Cost: -5 };
    const e = errors(project(u, b));
    expect(e.find((i) => i.componentId === u.id && /production cost/i.test(i.message))?.field).toBe('Cost');
    // Its boxes are columns (format 9): refused as a change's box of the column is.
    expect(e.some((i) => i.componentId === u.id && /“Moves” \(Modders: Moves\) must be a number of 1 or more/.test(i.message))).toBe(true);
    expect(e.some((i) => i.componentId === b.id && /“Production cost” \(Modders: Cost\) must be a number of -1 or more/.test(i.message))).toBe(true);
    // A fraction too, as format 8 refused it (the columns are whole numbers).
    const f = newUnit('Half');
    f.columns = { Combat: 5.5 };
    expect(errors(project(f)).some((i) => i.componentId === f.id && i.field === 'Combat' && /must be a whole number/.test(i.message))).toBe(true);
  });
});

describe('tweak and Defines values', () => {
  it('needs numbers in number columns and known Types in Type columns', () => {
    const t = newTweak('Odd Warriors');
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    t.columns = { Combat: 'abc', PrereqTech: 'TECH_NOPE' };
    const own = newTechnology('Bronze Working Two');
    const ok = newTweak('Fine Warriors');
    ok.area = 'unit';
    ok.row = { existing: 'UNIT_WARRIOR' };
    ok.columns = { PrereqTech: 'TECH_AV_BRONZE_WORKING_TWO', Combat: 9 };
    const d = newTweak('Rules');
    d.area = 'defines';
    d.columns = { MAX_CITY_HIT_POINTS: 'lots' };
    const e = errors(project(t, own, ok, d));
    expect(e.find((i) => i.componentId === t.id && /\(Modders: Combat\) takes a number/.test(i.message))?.field).toBe('Combat');
    expect(has(e, /\(Modders: PrereqTech\) is set to something that neither the game nor this mod has \(Modders: TECH_NOPE\)/)).toBe(true);
    expect(e.some((i) => i.componentId === ok.id)).toBe(false);
    expect(e.some((i) => i.componentId === d.id && /\(Modders: MAX_CITY_HIT_POINTS\) takes a number/.test(i.message))).toBe(true);
  });
});

describe('beliefs and reference columns', () => {
  it('a belief must be exactly one category; a policy branch must exist', () => {
    const two = newBelief('Double');
    two.row = { ...two.row, new: 'BELIEF_GODDESS_HUNT' };
    two.columns = { Founder: 1 };
    const none = newBelief('None');
    none.row = { ...none.row, new: 'BELIEF_GODDESS_HUNT' };
    none.columns = { Pantheon: 0 };
    const fine = newBelief('Fine');
    fine.row = { ...fine.row, new: 'BELIEF_GODDESS_HUNT' };
    const pol = newPolicy('Lost');
    pol.row = { ...pol.row, new: 'POLICY_ARISTOCRACY' };
    pol.columns = { PolicyBranchType: 'POLICY_BRANCH_NOPE', GridX: 2 };
    const e = errors(project(two, none, fine, pol));
    expect(e.some((i) => i.componentId === two.id && /2 kinds of belief at once/.test(i.message) && i.field === 'beliefType')).toBe(true);
    expect(e.some((i) => i.componentId === none.id && /no kind of belief/.test(i.message))).toBe(true);
    expect(e.some((i) => i.componentId === fine.id)).toBe(false);
    expect(e.some((i) => i.componentId === pol.id && /\(Modders: PolicyBranchType\) is set to something that neither the game nor this mod has \(Modders: POLICY_BRANCH_NOPE\)/.test(i.message))).toBe(true);
  });
});

describe('cloned policies', () => {
  it('a branch opener needs a branch, and a shared square of the branch panel warns', () => {
    const opener = newPolicy('Opener');
    opener.row = { ...opener.row, new: 'POLICY_TRADITION' };
    const placed = newPolicy('Placed opener');
    placed.row = { ...placed.row, new: 'POLICY_TRADITION' };
    placed.columns = { PolicyBranchType: 'POLICY_BRANCH_TRADITION', GridX: 5, GridY: 1 };
    const sameSquare = newPolicy('Twin');
    sameSquare.row = { ...sameSquare.row, new: 'POLICY_ARISTOCRACY' };
    sameSquare.columns = {}; // a new policy starts on a free square; this one keeps Aristocracy's
    const moved = newPolicy('Moved');
    moved.row = { ...moved.row, new: 'POLICY_ARISTOCRACY' };
    moved.columns = { GridY: 2 }; // column 1, row 2: free on the Tradition panel
    const onMonarchy = newPolicy('On Monarchy');
    onMonarchy.row = { ...onMonarchy.row, new: 'POLICY_ARISTOCRACY' };
    onMonarchy.columns = { GridX: 4, GridY: 3 };
    const p = project(opener, placed, sameSquare, moved, onMonarchy);
    // A warning: choosing a Branch on Basics makes it adoptable.
    expect(warnings(p).some((i) => i.componentId === opener.id && /Tradition opens or finishes a policy branch/.test(i.message) && i.field === 'PolicyBranchType')).toBe(true);
    expect(validateProject(p).filter((i) => i.componentId === placed.id)).toEqual([]);
    expect(warnings(p).some((i) => i.componentId === sameSquare.id && /keeps Aristocracy’s place/.test(i.message) && i.field === 'GridX')).toBe(true);
    expect(warnings(p).some((i) => i.componentId === moved.id && !i.todo)).toBe(false);
    expect(warnings(p).some((i) => i.componentId === onMonarchy.id && /taken by Monarchy/.test(i.message))).toBe(true);
  });
});

describe('civilization checks', () => {
  it('checks personality, repeated names, ignored start biases and a free unit with no technology', () => {
    const c = civ('Atlantis');
    c.ext.leader.columns = { ...c.ext.leader.columns, Boldness: 0, Meanness: 2.5 };
    // The same name twice is one row; the same name in other capitals is still a repeat.
    c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'a']) };
    c.lists = { ...c.lists, Civilization_Start_Along_Ocean: flagEdit('StartAlongOcean', true) };
    c.lists = { ...c.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_FOREST']) };
    c.ext.ability.columns = { ...c.ext.ability.columns, FreeUnit: 'UNITCLASS_WORKER' };
    const p = project(c);
    const e = errors(p);
    const w = warnings(p);
    expect(e.find((i) => /personality value “Boldness”/.test(i.message))?.field).toBe('Leaders.Boldness');
    expect(has(e, /personality value “Meanness” must be a whole number from 1 to 12/)).toBe(true);
    expect(w.find((i) => /city name “a” is listed more than once/.test(i.message))?.field).toBe('Civilization_CityNames');
    expect(has(w, /coastal start and also for kinds of land/)).toBe(true);
    // Given as the game starts (CvPlayer.cpp 1355-1365): nothing to say.
    expect(has(w, /Given when you research/)).toBe(false);

    const c2 = civ('Lemuria');
    c2.lists = { ...c2.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_FOREST']) };
    c2.lists = { ...c2.lists, Civilization_Start_Region_Avoid: pickEdit('RegionType', ['REGION_DESERT']) };
    expect(has(warnings(project(c2)), /so the avoided ones are ignored/)).toBe(true);
  });
});

describe('feature-only improvement sources', () => {
  it('is an error to clone one', () => {
    const imp = newImprovement('Sawpit');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_LUMBERMILL' };
    expect(errors(project(imp)).find((i) => /Lumber Mill can only be built on a terrain feature/.test(i.message))?.field).toBe('Improvement_ValidFeatures');
    // Choosing the features it is built on clears it (the generator writes Improvement_ValidFeatures).
    imp.lists = { ...imp.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
    expect(errors(project(imp)).some((i) => /can only be built on a terrain feature/.test(i.message))).toBe(false);
  });
});

describe('mod names', () => {
  it('refuses Windows device names and control characters, and warns on long paths', () => {
    const p = project();
    p.properties.name = 'CON';
    expect(has(errors(p), /Windows keeps for a device/)).toBe(true);
    p.properties.name = 'Tab\there';
    expect(has(errors(p), /Mod properties: the box “Mod name”, at character 4, has a tab .*which a file or folder name cannot have on Windows/)).toBe(true);
    const long = project(newBuilding('An Extremely Long Building Name For Testing Paths'));
    long.properties.name = 'M'.repeat(150);
    expect(has(warnings(long), /may not read one over 259/)).toBe(true);
  });
});

describe('inspect', () => {
  it('survives bad entities, reads single quotes and keeps blocked DLC out of dependencies', () => {
    const r = inspectModinfo(
      `<Mod id='ABC' version='3'><Properties><Name>Bad &#99999999; name</Name></Properties>` +
        `<Dependencies><Dlc id='DEP' /></Dependencies><Blocks><Dlc id="BLOCKED" /></Blocks>` +
        `<Files><File md5='X' import='1'>Art/a.dds</File></Files></Mod>`
    );
    expect(r.id).toBe('ABC');
    expect(r.version).toBe(3);
    expect(r.name).toContain('&#99999999;');
    expect(r.dlcDependencies).toEqual(['DEP']);
    expect(r.files[0]!.importIntoVFS).toBe(true);
  });
});

describe('display names in messages', () => {
  it('names the free unit by its label', () => {
    const b = newBuilding('Barracks Two');
    b.lists = { ...b.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_WORKER', count: 0 }]) };
    // A list since format 8: the row is named by its unit's label.
    expect(has(errors(project(b)), /\(.*Worker\): “How many” must be at least 1/)).toBe(true);
  });
});

describe('slots that come to zero', () => {
  it('warns when a specialist or Great Work type has no slots', () => {
    const b = newBuilding('Empty Hall');
    b.row = { ...b.row, new: 'BUILDING_MONUMENT' };
    b.columns = { ...b.columns, SpecialistType: 'SPECIALIST_SCIENTIST' };
    b.columns = { ...b.columns, GreatWorkSlotType: 'GREAT_WORK_SLOT_MUSIC' };
    b.columns = { ...b.columns, GreatWorkCount: 0 };
    const w = warnings(project(b));
    expect(w.find((i) => /0 slots and no Great Person points/.test(i.message))?.field).toBe('SpecialistCount');
    expect(has(w, /Music slots chosen but the slot count comes to 0/)).toBe(true);
  });
});
