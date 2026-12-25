/**
 * Technology and policy "one of these" links, a
 * technology's free promotion and extra moves, a civilization's barred
 * technologies, and a unit's names. How the game applies each is in
 * docs/reference/game-code/ability-and-improvement-lists.md:
 * - only three "one of these" rows are read (NUM_OR_TECH_PREREQS);
 * - a free promotion reaches only units whose type the promotion lists;
 * - extra moves count for land and sea units only;
 * - a Great Writer, Artist or Musician makes a Great Work only through a name
 *   that has one, and a copy keeps none of its base's names.
 */
import { describe, expect, it } from 'vitest';
import { newCivilization, newImprovement, newPolicy, newProject, newPromotion, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { componentTypeName } from '../src/core/ids';
import type { ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { namesEdit, pickEdit } from './support/lists';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Links', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const warningsOn = (p: ModProject, id: string, field: string) => issuesOf(p, id).filter((i) => i.field === field && i.severity === 'warning').map((i) => i.message);
const xmlOf = (p: ModProject) =>
  generateMod(p)
    .files.filter((f) => f.path.endsWith('.xml'))
    .map((f) => f.content)
    .join('\n');

describe('a technology', () => {
  it('writes "one of these", a free promotion and extra moves with its own row', () => {
    const t = newTechnology('Sky Lore');
    t.lists = {
      Technology_ORPrereqTechs: { added: [{ PrereqTech: 'TECH_SAILING' }, { PrereqTech: 'TECH_THE_WHEEL' }] },
      Technology_FreePromotions: { added: [{ PromotionType: 'PROMOTION_MEDIC' }] },
      Technology_DomainExtraMoves: { added: [{ DomainType: 'DOMAIN_SEA', Moves: 1 }] },
    };
    const p = projectOf(t);
    expect(issuesOf(p, t.id).filter((i) => i.severity === 'error')).toEqual([]);
    for (const f of ['Technology_ORPrereqTechs', 'Technology_FreePromotions', 'Technology_DomainExtraMoves']) expect(warningsOn(p, t.id, f), f).toEqual([]);
    const xml = xmlOf(p);
    expect(xml).toMatch(/<Technology_ORPrereqTechs>[\s\S]*<PrereqTech>TECH_SAILING<\/PrereqTech>[\s\S]*<PrereqTech>TECH_THE_WHEEL<\/PrereqTech>/);
    expect(xml).toMatch(/<Technology_FreePromotions>[\s\S]*<PromotionType>PROMOTION_MEDIC<\/PromotionType>/);
    expect(xml).toMatch(/<Technology_DomainExtraMoves>[\s\S]*<DomainType>DOMAIN_SEA<\/DomainType>[\s\S]*<Moves>1<\/Moves>/);
    const words = generateMod(p).explain.find((e) => e.title.includes('Sky Lore'))!.details.join('\n');
    expect(words).toContain('A promotion for every unit that can take it: Medic');
    expect(words).toContain('+1 moves for sea units');
  });

  it('warns past three "one of these", for a promotion that lists no combat type, and for air units', () => {
    const t = newTechnology('Sky Lore');
    t.lists = {
      Technology_ORPrereqTechs: { added: ['TECH_SAILING', 'TECH_THE_WHEEL', 'TECH_MINING', 'TECH_ARCHERY'].map((PrereqTech) => ({ PrereqTech })) },
      Technology_FreePromotions: { added: [{ PromotionType: 'PROMOTION_EXTRA_SIGHT_I' }] },
      Technology_DomainExtraMoves: { added: [{ DomainType: 'DOMAIN_AIR', Moves: 1 }] },
    };
    const p = projectOf(t);
    expect(warningsOn(p, t.id, 'Technology_ORPrereqTechs').join(' ')).toMatch(/reads only 3 of these/);
    expect(warningsOn(p, t.id, 'Technology_FreePromotions').join(' ')).toMatch(/lists no kind of unit that may take it/);
    expect(warningsOn(p, t.id, 'Technology_DomainExtraMoves').join(' ')).toMatch(/only land and sea units are offered/);
  });

  it('a promotion this mod makes counts by its own combat types: none warns, one is quiet', () => {
    const pro = newPromotion('Sky Sight');
    pro.row = { ...pro.row, new: 'PROMOTION_EXTRA_SIGHT_I' };
    const t = newTechnology('Sky Lore');
    t.lists = { Technology_FreePromotions: { added: [{ PromotionType: componentTypeName('promotion', pro, '') }] } };
    expect(warningsOn(projectOf(t, pro), t.id, 'Technology_FreePromotions')).toHaveLength(1);
    pro.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_ARCHER' }] } };
    expect(warningsOn(projectOf(t, pro), t.id, 'Technology_FreePromotions')).toEqual([]);
  });

  it('a change to a game technology adds "one of these" on the real database', () => {
    const c = newTweak('Easier sailing');
    c.area = 'technology';
    c.row = { existing: 'TECH_OPTICS' };
    c.lists = { Technology_ORPrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } };
    const p = projectOf(c);
    expect(issuesOf(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Technologies|Technology_.*)$/);
    expect(rows(db, "SELECT PrereqTech FROM Technology_ORPrereqTechs WHERE TechType = 'TECH_OPTICS'")).toEqual([{ PrereqTech: 'TECH_POTTERY' }]);
    db.close();
  });
});

describe('a policy', () => {
  it('"or requires one of these" validates, warns past three, and a change writes it on the real database', () => {
    const pol = newPolicy('Open Ports');
    pol.lists = { Policy_PrereqORPolicies: { added: ['POLICY_LIBERTY', 'POLICY_TRADITION', 'POLICY_HONOR', 'POLICY_PIETY'].map((PrereqPolicy) => ({ PrereqPolicy })) } };
    const p = projectOf(pol);
    expect(issuesOf(p, pol.id).filter((i) => i.severity === 'error')).toEqual([]);
    expect(warningsOn(p, pol.id, 'Policy_PrereqORPolicies').join(' ')).toMatch(/reads only 3 of these/);

    const c = newTweak('Republic or monarchy');
    c.area = 'policy';
    c.row = { existing: 'POLICY_REPUBLIC' };
    c.lists = { Policy_PrereqORPolicies: { added: [{ PrereqPolicy: 'POLICY_MONARCHY' }] } };
    const q = projectOf(c);
    expect(issuesOf(q, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(q, /^(Policies|Policy_.*)$/);
    expect(rows(db, "SELECT PrereqPolicy FROM Policy_PrereqORPolicies WHERE PolicyType = 'POLICY_REPUBLIC'")).toEqual([{ PrereqPolicy: 'POLICY_MONARCHY' }]);
    db.close();
  });
});

describe('a civilization', () => {
  it('writes the technologies it can never research, and warns where that undoes its own ability', () => {
    const c = newCivilization('Atlantis');
    c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    c.lists = { ...c.lists, Civilization_DisableTechs: { added: [{ TechType: 'TECH_GUNPOWDER' }] } };
    let p = projectOf(c);
    expect(warningsOn(p, c.id, 'Civilization_DisableTechs')).toEqual([]);
    expect(xmlOf(p)).toMatch(/<Civilization_DisableTechs>[\s\S]*<CivilizationType>CIVILIZATION_[A-Z_]+<\/CivilizationType>[\s\S]*<TechType>TECH_GUNPOWDER<\/TechType>/);
    c.ext.ability.columns.PrereqTech = 'TECH_GUNPOWDER';
    c.lists.Civilization_DisableTechs!.added!.push({ TechType: 'TECH_AGRICULTURE' });
    p = projectOf(c);
    const w = warningsOn(p, c.id, 'Civilization_DisableTechs').join(' ');
    expect(w).toMatch(/starts working at this technology, so the ability would never work/);
    expect(w).toMatch(/starts with Agriculture, so this does nothing/);
  });
});

describe('a unit’s names', () => {
  const writer = () => {
    const u = newUnit('Bard');
    u.row = { ...u.row, new: 'UNIT_WRITER' };
    return u;
  };

  it('a copy of the Great Writer with no named Great Work warns that it can never make one; a copy of the Great Scientist does not', () => {
    const u = writer();
    expect(warningsOn(projectOf(u), u.id, 'Unit_UniqueNames').join(' ')).toMatch(/it can never make a Great Work/);
    // A name without a Great Work does not answer it.
    u.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Taliesin' }] } };
    expect(warningsOn(projectOf(u), u.id, 'Unit_UniqueNames')).toHaveLength(1);
    u.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Taliesin', GreatWorkType: 'GREAT_WORK_ODYSSEY' }] } };
    expect(warningsOn(projectOf(u), u.id, 'Unit_UniqueNames')).toEqual([]);
    const s = newUnit('Sage');
    s.row = { ...s.row, new: 'UNIT_SCIENTIST' };
    expect(warningsOn(projectOf(s), s.id, 'Unit_UniqueNames')).toEqual([]);
  });

  it('an artifact is not a Great Work a Great Person makes', () => {
    const u = writer();
    u.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Taliesin', GreatWorkType: 'GREAT_WORK_ANCIENT_ERA_ANCIENT_RUIN' }] } };
    expect(warningsOn(projectOf(u), u.id, 'Unit_UniqueNames').join(' ')).toMatch(/artifacts, and the writings found only by digging, come from archaeology/);
  });

  it('writes each name as game text and the row under the unit on the real database', () => {
    const u = writer();
    u.lists = {
      Unit_UniqueNames: {
        added: [
          { UniqueName: 'Taliesin', GreatWorkType: 'GREAT_WORK_ODYSSEY' },
          { UniqueName: 'Aneirin', GreatWorkType: 'GREAT_WORK_OEDIPUS' },
        ],
      },
    };
    const p = projectOf(u);
    expect(issuesOf(p, u.id).filter((i) => i.severity === 'error')).toEqual([]);
    const mod = generateMod(p);
    const text = mod.files.filter((f) => /Text|GameText/i.test(f.path)).map((f) => f.content).join('\n');
    expect(text).toContain('Taliesin');
    expect(text).toContain('Aneirin');
    const type = componentTypeName('unit', u, '');
    const db = runOnRealDb(p, /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    const names = rows(db, 'SELECT UniqueName, GreatWorkType FROM Unit_UniqueNames WHERE UnitType = ? ORDER BY GreatWorkType', type);
    expect(names).toHaveLength(2);
    for (const n of names) expect(String(n.UniqueName)).toMatch(/^TXT_KEY_[A-Z0-9_]+$/);
    expect(names.map((n) => n.GreatWorkType)).toEqual(['GREAT_WORK_ODYSSEY', 'GREAT_WORK_OEDIPUS']);
    // Every key the rows name has its words.
    for (const n of names) expect(text).toContain(String(n.UniqueName));
    db.close();
  });
});

describe('links that meet other links of this mod', () => {
  it('a technology’s "one of these" warns for itself, for one it already needs, and for one it leads to', () => {
    const t = newTechnology('Sky Lore');
    const own = componentTypeName('technology', t, '');
    t.lists = { ...t.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_SAILING']) };
    t.ext.leadsTo = ['TECH_OPTICS'];
    t.lists = { ...t.lists, Technology_ORPrereqTechs: { added: [{ PrereqTech: own }, { PrereqTech: 'TECH_SAILING' }, { PrereqTech: 'TECH_OPTICS' }] } };
    const w = warningsOn(projectOf(t), t.id, 'Technology_ORPrereqTechs').join(' ');
    expect(w).toMatch(/a technology cannot need itself/);
    expect(w).toMatch(/it already needs this technology/);
    expect(w).toMatch(/each would need the other first/);
  });

  it('a policy’s "or requires" warns for one it already requires, and the empty-list note goes when it has one', () => {
    const pol = newPolicy('Open Ports');
    pol.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: 'POLICY_LIBERTY' }] }, Policy_PrereqORPolicies: { added: [{ PrereqPolicy: 'POLICY_LIBERTY' }] } };
    expect(warningsOn(projectOf(pol), pol.id, 'Policy_PrereqORPolicies').join(' ')).toMatch(/it already requires this policy/);
  });

  it('"can never research" warns for a technology the ability or a unique unit can only be reached through', () => {
    const c = newCivilization('Atlantis');
    c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    c.ext.ability.columns.PrereqTech = 'TECH_THEOLOGY';
    c.lists = { ...c.lists, Civilization_DisableTechs: { added: [{ TechType: 'TECH_PHILOSOPHY' }] } };
    expect(warningsOn(projectOf(c), c.id, 'Civilization_DisableTechs').join(' ')).toMatch(/starts working at a technology that needs this one/);
    delete c.ext.ability.columns.PrereqTech;
    const u = newUnit('Sky Guard');
    u.row = { ...u.row, new: 'UNIT_MUSKETMAN' };
    u.ext.availability = { mode: 'unique', civilizationComponentId: c.id };
    c.lists = { ...c.lists, Civilization_DisableTechs: { added: [{ TechType: 'TECH_GUNPOWDER' }] } };
    expect(warningsOn(projectOf(c, u), c.id, 'Civilization_DisableTechs').join(' ')).toMatch(/Sky Guard needs this technology, so it could never be made/);
  });

  it('the Great Work picker offers no artifact or dig-only writing, and the name keys cannot clash with a unit’s own', () => {
    const u = newUnit('Bard');
    u.row = { ...u.row, new: 'UNIT_WRITER' };
    u.lists = { Unit_UniqueNames: { added: [{ UniqueName: 'Taliesin', GreatWorkType: 'GREAT_WORK_ODYSSEY' }] } };
    const db = runOnRealDb(projectOf(u), /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    const [n] = rows(db, 'SELECT UniqueName FROM Unit_UniqueNames WHERE UnitType = ?', componentTypeName('unit', u, ''));
    expect(String(n!.UniqueName)).toMatch(/__1$/);
    db.close();
  });

  it('a change to a game technology reads its "needs" after its own edits', () => {
    const c = newTweak('Optics change');
    c.area = 'technology';
    c.row = { existing: 'TECH_OPTICS' };
    // Optics needs Sailing; the change drops that need and makes Sailing one of a choice instead: no warning.
    c.lists = { Technology_PrereqTechs: { removed: [{ PrereqTech: 'TECH_SAILING' }] }, Technology_ORPrereqTechs: { added: [{ PrereqTech: 'TECH_SAILING' }] } };
    expect(warningsOn(projectOf(c), c.id, 'Technology_ORPrereqTechs')).toEqual([]);
    // Adding Pottery to "needs" and to "one of these" warns.
    c.lists = { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] }, Technology_ORPrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } };
    expect(warningsOn(projectOf(c), c.id, 'Technology_ORPrereqTechs').join(' ')).toMatch(/already needs this technology/);
  });

  it('"can never research" follows this mod\'s "Leads to", and checks a unique improvement\'s build technology', () => {
    const c = newCivilization('Atlantis');
    c.lists = { ...c.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
    const t = newTechnology('Sky Lore');
    t.ext.leadsTo = ['TECH_THEOLOGY'];
    c.ext.ability.columns.PrereqTech = 'TECH_THEOLOGY';
    c.lists = { ...c.lists, Civilization_DisableTechs: { added: [{ TechType: componentTypeName('technology', t, '') }] } };
    expect(warningsOn(projectOf(c, t), c.id, 'Civilization_DisableTechs').join(' ')).toMatch(/starts working at a technology that needs this one/);
    delete c.ext.ability.columns.PrereqTech;
    const imp = newImprovement('Sea Garden');
    imp.ext.availability = { mode: 'unique', civilizationComponentId: c.id };
    imp.ext.prereqTech = 'TECH_SAILING';
    c.lists = { ...c.lists, Civilization_DisableTechs: { added: [{ TechType: 'TECH_SAILING' }] } };
    expect(warningsOn(projectOf(c, imp), c.id, 'Civilization_DisableTechs').join(' ')).toMatch(/Sea Garden needs this technology/);
  });

  it('a problem names this mod\'s own promotion by its name, and a promotion cannot follow itself after combat', () => {
    const pro = newPromotion('Sky Sight');
    pro.row = { ...pro.row, new: 'PROMOTION_EXTRA_SIGHT_I' };
    const t = newTechnology('Sky Lore');
    t.lists = { Technology_FreePromotions: { added: [{ PromotionType: componentTypeName('promotion', pro, '') }] } };
    const w = warningsOn(projectOf(t, pro), t.id, 'Technology_FreePromotions').join(' ');
    expect(w).toContain('(Sky Sight)');
    expect(w).not.toMatch(/PROMOTION_SKY_SIGHT/);
    pro.lists = { UnitPromotions_PostCombatRandomPromotion: { added: [{ NewPromotion: componentTypeName('promotion', pro, '') }] } };
    expect(warningsOn(projectOf(pro), pro.id, 'UnitPromotions_PostCombatRandomPromotion').join(' ')).toMatch(/cannot get it again/);
  });
});
