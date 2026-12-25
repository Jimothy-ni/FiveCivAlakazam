/**
 * The civilization editor, core side: the unique ability's new child tables are
 * generated with the ability's Type, its Yes/No columns are written the game's
 * way, rows naming this mod's own items wait for the SQL phase, an unchosen
 * "Looks like" still builds, and validation names each problem by the box the
 * user sees. Ends with a dry run on the real game tables
 * (docs/reference/civ5db): every generated row fits its table's columns and
 * every Type it names exists.
 */
import { describe, it, expect } from 'vitest';
import { newCivilization, newProject, newPromotion } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { componentTypeName, traitTypeName, componentTypeName as typeOf } from '../src/core/ids';
import { childTableSpec, childTablesFor } from '../src/core/schema/childTables';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { DB_TRAITS_COLUMNS } from '../src/core/schema/civ5db.generated';
import type { CivilizationComponent, ModProject } from '../src/core/types';
import { realDb, rows } from './support/civ5dbReal';
import { flagEdit, namesEdit, oneEdit } from './support/lists';
import { withText } from '../src/core/types';

/** A civilization that builds cleanly, with every new ability table set. */
function richCiv(): { project: ModProject; civ: CivilizationComponent } {
  const project = newProject('Atlantis', 'T');
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis', 'Coral', 'Reef', 'Kelp', 'Pearl', 'Shoal', 'Tide', 'Wave']) };
  civ.lists = { ...civ.lists, Civilization_SpyNames: namesEdit('SpyName', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) };
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_ENGLAND';
  civ.ext.borrowSceneFromLeader = 'LEADER_ELIZABETH';
  civ.ext.ability.columns = { WonderProductionModifier: 20, FightWellDamaged: 1, PrereqTech: 'TECH_SAILING', CombatBonusImprovement: 'IMPROVEMENT_MOAI' };
  civ.ext.ability.texts = withText(civ.ext.ability.texts, 'Description', 'Wonders are built 20% faster.');
  civ.lists = {
    ...civ.lists,
    Civilization_Religions: oneEdit('ReligionType', 'RELIGION_TAOISM'),
    Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_AMPHIBIOUS' }] },
    Trait_ResourceQuantityModifiers: { added: [{ ResourceType: 'RESOURCE_IRON', ResourceQuantityModifier: 100 }] },
    Trait_MovesChangeUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MOUNTED', MovesChange: 1 }] },
    Trait_MaintenanceModifierUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', MaintenanceModifier: -50 }] },
    Trait_YieldChangesPerTradePartner: { added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }] },
    Trait_NoTrain: { added: [{ UnitClassType: 'UNITCLASS_SETTLER' }] },
    Civilization_Start_Place_First_Along_Ocean: { added: [{ PlaceFirst: 1 }] },
    // Its leader's words where the game has no shared line (a leader with none there says nothing).
    Diplomacy_Responses: {
      added: [
        { ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'Welcome to the deep.' },
        { ResponseType: 'RESPONSE_DEFEATED', Response: 'The sea takes us back.' },
      ],
    },
  };
  civ.lists = { ...civ.lists, Civilization_Start_Along_Ocean: flagEdit('StartAlongOcean', true) };
  project.components.push(civ);
  return { project, civ };
}

const xmlOf = (p: ModProject) => generateMod(p).files.filter((f) => f.path.endsWith('.xml')).map((f) => f.content).join('\n');
const sqlOf = (p: ModProject) => generateMod(p).files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');

/** The rows of every table in a GameData XML document. */
function parseGameData(xml: string): { table: string; row: Record<string, string> }[] {
  const out: { table: string; row: Record<string, string> }[] = [];
  const body = xml.slice(xml.indexOf('<GameData>') + 10, xml.lastIndexOf('</GameData>'));
  for (const t of body.matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)) {
    for (const r of t[2]!.matchAll(/<Row(?: [^>]*)?>([\s\S]*?)<\/Row>/g)) {
      const row: Record<string, string> = {};
      for (const c of r[1]!.matchAll(/<(\w+)>([^<]*)<\/\1>/g)) row[c[1]!] = c[2]!;
      out.push({ table: t[1]!, row });
    }
  }
  return out;
}

describe('the civilization child tables', () => {
  it('a civilization may write exactly the tables of childTables/civilizations.ts', () => {
    expect(childTablesFor('civilization').map((s) => s.table).sort()).toEqual(
      [
        'Civilization_Start_Place_First_Along_Ocean',
        'Trait_FreePromotionUnitCombats',
        'Trait_MaintenanceModifierUnitCombats',
        'Trait_MovesChangeUnitCombats',
        'Trait_NoTrain',
        'Trait_ResourceQuantityModifiers',
        'Trait_YieldChangesPerTradePartner',
        'Trait_YieldChanges',
        'Trait_YieldModifiers',
        'Trait_YieldChangesStrategicResources',
        'Trait_YieldChangesNaturalWonder',
        'Trait_YieldChangesIncomingTradeRoute',
        'Trait_ExtraYieldThresholds',
        'Trait_FreeResourceFirstXCities',
        'Civilization_DisableTechs',
        // The starting kit.
        'Civilization_FreeBuildingClasses',
        'Civilization_FreeTechs',
        'Civilization_FreeUnits',
        // format 8: its typed lists, as a change's lists are.
        'Civilization_CityNames',
        'Civilization_SpyNames',
        'Civilization_Start_Along_Ocean',
        'Civilization_Start_Along_River',
        'Civilization_Start_Region_Priority',
        'Civilization_Start_Region_Avoid',
        'Civilization_Religions',
        'Leader_Flavors',
        'Leader_MajorCivApproachBiases',
        'Leader_MinorCivApproachBiases',
        'Trait_Terrains',
        'Trait_ImprovementYieldChanges',
        'Trait_SpecialistYieldChanges',
        'Trait_UnimprovedFeatureYieldChanges',
        // A leader's own diplomacy lines.
        'Diplomacy_Responses',
      ].sort()
    );
  });

  it('writes each added row in the XML with the unique ability (or the civilization) as its parent', () => {
    const { project, civ } = richCiv();
    const trait = traitTypeName(civ, '');
    const civType = componentTypeName('civilization', civ, '');
    const parsed = parseGameData(xmlOf(project));
    const of = (table: string) => parsed.filter((r) => r.table === table).map((r) => r.row);
    expect(of('Trait_FreePromotionUnitCombats')).toEqual([{ TraitType: trait, UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_AMPHIBIOUS' }]);
    expect(of('Trait_ResourceQuantityModifiers')).toEqual([{ TraitType: trait, ResourceType: 'RESOURCE_IRON', ResourceQuantityModifier: '100' }]);
    expect(of('Trait_MovesChangeUnitCombats')).toEqual([{ TraitType: trait, UnitCombatType: 'UNITCOMBAT_MOUNTED', MovesChange: '1' }]);
    expect(of('Trait_MaintenanceModifierUnitCombats')).toEqual([{ TraitType: trait, UnitCombatType: 'UNITCOMBAT_MELEE', MaintenanceModifier: '-50' }]);
    expect(of('Trait_YieldChangesPerTradePartner')).toEqual([{ TraitType: trait, YieldType: 'YIELD_GOLD', Yield: '3' }]);
    expect(of('Trait_NoTrain')).toEqual([{ TraitType: trait, UnitClassType: 'UNITCLASS_SETTLER' }]);
    expect(of('Civilization_Start_Place_First_Along_Ocean')).toEqual([{ CivilizationType: civType, PlaceFirst: '1' }]);
  });

  it('writes a Yes/No ability setting as "true", and numbers and Types as they are', () => {
    const { project } = richCiv();
    const traits = parseGameData(xmlOf(project)).find((r) => r.table === 'Traits')!.row;
    expect(traits.FightWellDamaged).toBe('true');
    expect(traits.WonderProductionModifier).toBe('20');
    expect(traits.PrereqTech).toBe('TECH_SAILING');
  });

  it('explains each row in words in the preview', () => {
    const { project } = richCiv();
    const lines = generateMod(project).explain.flatMap((e) => e.details).join('\n');
    expect(lines).toContain('Melee units start with Amphibious');
    expect(lines).toContain('+100% Iron');
    expect(lines).toContain('+1 movement for Mounted units');
    expect(lines).toContain('-50% upkeep for Melee units');
    expect(lines).toContain('Yields for each trade partner: +3 Gold.');
    expect(lines).toContain('Cannot train: Settler.');
    expect(lines).toContain('Placed first on the coast: yes.');
  });

  it("puts a row naming this mod's own promotion in the SQL phase, after the promotion exists", () => {
    const { project, civ } = richCiv();
    const promo = newPromotion('Tide Blessing');
    project.components.unshift(promo);
    const own = typeOf('promotion', promo, '');
    civ.lists!.Trait_FreePromotionUnitCombats!.added!.push({ UnitCombatType: 'UNITCOMBAT_NAVALMELEE', PromotionType: own });
    const inXml = parseGameData(xmlOf(project)).filter((r) => r.table === 'Trait_FreePromotionUnitCombats').map((r) => r.row.PromotionType);
    const sql = sqlOf(project);
    expect(inXml).toEqual(['PROMOTION_AMPHIBIOUS']); // the game's own stays in the XML
    expect(sql).toMatch(new RegExp(`INSERT INTO Trait_FreePromotionUnitCombats \\(TraitType, UnitCombatType, PromotionType\\) VALUES \\('${traitTypeName(civ, '')}', 'UNITCOMBAT_NAVALMELEE', '${own}'\\)`));
  });

  it('writes the civ after the promotion its row names, even when the promotion comes later in the list', () => {
    const { project, civ } = richCiv();
    const promo = newPromotion('Tide Blessing');
    project.components.push(promo); // after the civ
    const own = typeOf('promotion', promo, '');
    civ.lists!.Trait_FreePromotionUnitCombats!.added!.push({ UnitCombatType: 'UNITCOMBAT_NAVALMELEE', PromotionType: own });
    const sql = sqlOf(project);
    const created = sql.indexOf(`'${own}'`);
    const granted = sql.indexOf('INSERT INTO Trait_FreePromotionUnitCombats');
    expect(created).toBeGreaterThanOrEqual(0);
    expect(granted).toBeGreaterThan(created);
  });
});

describe('Looks like', () => {
  it('a new civilization chooses nothing: validation asks on Basics, and the mod still builds looking like Greece', () => {
    const { project, civ } = richCiv();
    civ.ext.borrowArtFromCiv = '';
    civ.ext.borrowSceneFromLeader = '';
    const issues = validateProject(project);
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(issues.find((i) => /choose what your civilization looks like on Basics/.test(i.message))?.field).toBe('ext.borrowArtFromCiv');
    const sql = sqlOf(project);
    expect(sql).toContain("WHERE Type = 'CIVILIZATION_GREECE'");
    expect(sql).toContain("WHERE Type = 'LEADER_ALEXANDER'");
  });

  it('an empty leader scene follows Looks like', () => {
    const { project, civ } = richCiv();
    civ.ext.borrowSceneFromLeader = '';
    expect(validateProject(project).filter((i) => i.field === 'ext.borrowSceneFromLeader')).toEqual([]);
    expect(sqlOf(project)).toContain("WHERE Type = 'LEADER_ELIZABETH'");
  });
});

describe('validation names the box', () => {
  const issuesWith = (edit: (c: CivilizationComponent) => void) => {
    const { project, civ } = richCiv();
    edit(civ);
    return validateProject(project);
  };

  it('the rich civilization has no problems; its ability, a collage of game abilities, is said to share them', () => {
    expect(validateProject(richCiv().project).map((i) => i.message)).toEqual([
      expect.stringMatching(/^The mod has no summary or description/),
      expect.stringMatching(/no civilization icon/),
      // Its ability starts at a technology, and the wonder bonus is read once, before any is known (CvPlayer.cpp 583-629).
      expect.stringMatching(/^“Atlantis”: the game gives “Wonder production \(%\)” once, as a game starts, but this ability only starts working at Sailing/),
      expect.stringMatching(/^“Atlantis”: More of a resource: its ability shares what only one of the game’s own has: \+100% Iron, as Russia’s ability .*Japan’s ability .*Mongolia’s ability .*, and 4 more\./),
      expect.stringMatching(/its leader still has the name “New Leader”/),
    ]);
  });

  it('refuses a setting the Traits table does not have, and one the app writes itself', () => {
    const bad = issuesWith((c) => (c.ext.ability.columns = { NotAColumn: 1, Description: 'x' })).filter((i) => i.severity === 'error');
    expect(bad.map((i) => i.field)).toEqual(['ext.ability.columns', 'ext.ability.columns']);
    expect(bad[0]!.message).toMatch(/\(Modders: NotAColumn\)/);
  });

  it('a Yes/No setting must be Yes or No, a number a whole number, a picker a real Type', () => {
    const bad = issuesWith((c) => (c.ext.ability.columns = { FightWellDamaged: 5, ExtraSpies: 'two', PrereqTech: 'TECH_NOPE' })).filter((i) => i.severity === 'error');
    expect(bad.map((i) => [i.field, i.message.replace(/^“[^”]+”: /, '')])).toEqual([
      ['FightWellDamaged', '“Units fight at full strength when damaged” (Modders: FightWellDamaged) is Yes or No (1 or 0), but it is set to 5. Choose Yes or No.'],
      ['ExtraSpies', '“Extra spies” (Modders: ExtraSpies) takes a number, but it is set to “two”. Type a number.'],
      ['PrereqTech', '“Starts working at” (Modders: PrereqTech) is set to something that neither the game nor this mod has (Modders: TECH_NOPE). Choose another, or remove it.'],
    ]);
  });

  it('warns on a "More of a resource" percentage that looks like a count', () => {
    const w = issuesWith((c) => (c.lists!.Trait_ResourceQuantityModifiers = { added: [{ ResourceType: 'RESOURCE_IRON', ResourceQuantityModifier: 1 }] }));
    expect(w.find((i) => /More of a resource: 1% more Iron adds nothing/.test(i.message))?.field).toBe('Trait_ResourceQuantityModifiers');
  });

  it('refuses a child row naming a promotion the game does not have, on that table', () => {
    const e = issuesWith((c) => (c.lists!.Trait_FreePromotionUnitCombats = { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_NOPE' }] }));
    expect(e.find((i) => i.severity === 'error' && /PROMOTION_NOPE/.test(i.message))?.field).toBe('Trait_FreePromotionUnitCombats');
  });

  it('a technology with no free unit warns at the free unit; a free unit with none is given at the start', () => {
    const free = (columns: Record<string, string>) => issuesWith((c) => (c.ext.ability.columns = { ...c.ext.ability.columns, ...columns })).find((i) => /“Given when you research”/.test(i.message))?.field;
    expect(free({ FreeUnitPrereqTech: 'TECH_SAILING' })).toBe('FreeUnit');
    expect(free({ FreeUnit: 'UNITCLASS_WORKER' })).toBeUndefined();
  });
});

describe('TABLE_FIELDS.Traits', () => {
  it('every Traits column is in a goal group of the Unique ability tab, or written by the app', () => {
    const grouped = columnGroupColumns(TABLE_FIELDS.Traits!.groups);
    const covered = new Set([...grouped, ...TABLE_FIELDS.Traits!.featured, ...(TABLE_FIELDS.Traits!.hidden ?? []).map((h) => h.column)]);
    expect(DB_TRAITS_COLUMNS.filter((c) => !covered.has(c))).toEqual([]);
    expect(new Set(TABLE_FIELDS.Traits!.groups.map((g) => g.tab))).toEqual(new Set(['ability']));
  });

  it('each child table spec has a label and a hint', () => {
    for (const s of childTablesFor('civilization')) {
      expect(s.label, s.table).toBeTruthy();
      expect(childTableSpec(s.table)!.hint, s.table).toBeTruthy();
    }
  });
});

describe('real-data dry run (docs/reference/civ5db)', () => {
  it('every generated ability and start row fits its game table, and every Type it names exists', () => {
    const { project } = richCiv();
    const parsed = parseGameData(xmlOf(project)).filter((r) => /^(Traits|Trait_\w+|Civilization_Start_Place_First_Along_Ocean)$/.test(r.table));
    expect(parsed.length).toBeGreaterThan(7);
    const db = realDb(/^(Traits|Trait_\w+|Civilization_Start_Place_First_Along_Ocean|UnitPromotions|UnitCombatInfos|Resources|UnitClasses|Yields|Technologies|Improvements)$/);
    for (const { table, row } of parsed) {
      const cols = Object.keys(row);
      // An unknown column fails here, as it would make the game drop the file.
      db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c]!));
    }
    const refs: [string, string][] = [
      ['UnitCombatType', 'UnitCombatInfos'],
      ['PromotionType', 'UnitPromotions'],
      ['ResourceType', 'Resources'],
      ['UnitClassType', 'UnitClasses'],
      ['YieldType', 'Yields'],
      ['PrereqTech', 'Technologies'],
      ['CombatBonusImprovement', 'Improvements'],
    ];
    const missing: string[] = [];
    for (const { table, row } of parsed) {
      for (const [col, refTable] of refs) {
        const v = row[col];
        if (v && rows(db, `SELECT 1 FROM "${refTable}" WHERE Type = ?`, v).length === 0) missing.push(`${table}.${col} = ${v}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
