/**
 * Trait_FreePromotions is never read by the game. In the
 * unmodified Firaxis source (the one docs/reference/game-code cites):
 *   - no query names the table: `grep -rn Trait_FreePromotion` finds only Trait_FreePromotionUnitCombats, loaded in
 *     CvGameCoreDLL_Expansion2/CvTraitClasses.cpp 1020-1042 (the SELECT at 1027; Expansion1 823, base game 650);
 *   - a trait's promotions reach a unit only in CvUnit::init, CvGameCoreDLL_Expansion2/CvUnit.cpp 483-495, by the
 *     unit's combat type (HasFreePromotionUnitCombat, CvTraitClasses.cpp 1881); a unit with none gets nothing.
 * The table is only defined (Assets/DLC/Expansion2/Gameplay/XML/Civilizations/CIV5Traits.xml 136) and no game trait
 * has a row. So 5CAM does not offer it (tableCautions.ts says why), and a project's rows of it become the same
 * promotions by combat type on load (migrateFormat13.ts, step 5). docs/reference/game-code/ability-and-improvement-lists.md
 * has it.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newCivilization, newProject, newPromotion, newTweak, newUnitCombat } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { loadProject } from '../src/core/migrate';
import { METHOD_CATALOG } from '../src/core/methodCatalog';
import { allChildTableSpecs, childTableSpec } from '../src/core/schema/childTables';
import { DB_UNIT_COMBATS } from '../src/core/schema/civ5db.generated';
import { tableCautions } from '../src/core/schema/tableCautions';
import { isNew, type ModProject } from '../src/core/types';

/** The Firaxis source: CIV5_DLL_SOURCE names the folder that holds CvGameCoreDLL_Expansion2; skipped when unset or not there. */
const DLL = process.env.CIV5_DLL_SOURCE ?? '';
const hasDll = !!DLL && existsSync(join(DLL, 'CvGameCoreDLL_Expansion2', 'CvUnit.cpp'));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(join(dir, e.name)) : /\.(cpp|h|inl|sql|lua)$/i.test(e.name) ? [join(dir, e.name)] : []
  );
}
const lines = (file: string) => readFileSync(join(DLL, 'CvGameCoreDLL_Expansion2', file), 'utf8').split(/\r?\n/);

describe.skipIf(!hasDll)('the game code (CIV5_DLL_SOURCE)', () => {
  it('names Trait_FreePromotions nowhere; only Trait_FreePromotionUnitCombats is loaded', () => {
    const hits = sourceFiles(DLL).flatMap((f) =>
      readFileSync(f, 'latin1').split(/\r?\n/).flatMap((l, i) => (/Trait_FreePromotion/.test(l) ? [{ f: f.slice(DLL.length + 1), i: i + 1, l }] : []))
    );
    expect(hits.filter((h) => /Trait_FreePromotions\b/.test(h.l))).toEqual([]);
    expect(hits.map((h) => `${h.f}:${h.i}`).sort()).toEqual([
      'CvGameCoreDLL/CvTraitClasses.cpp:650',
      'CvGameCoreDLL_Expansion1/CvTraitClasses.cpp:823',
      'CvGameCoreDLL_Expansion2/CvTraitClasses.cpp:1027',
    ]);
  });

  it('gives a trait promotion only by the unit’s combat type (CvUnit.cpp 483-495, CvTraitClasses.cpp 1881)', () => {
    const unit = lines('CvUnit.cpp');
    expect(unit[483]).toContain('const UnitCombatTypes unitCombatType = getUnitCombatType();');
    expect(unit[484]).toContain('if(unitCombatType != NO_UNITCOMBAT)');
    expect(unit[490]).toContain('kPlayer.GetPlayerTraits()->HasFreePromotionUnitCombat(promotionID, unitCombatType)');
    expect(lines('CvTraitClasses.cpp')[1880]).toContain('bool CvPlayerTraits::HasFreePromotionUnitCombat(');
    expect(lines('CvTraitClasses.cpp')[1026]).toContain('from Trait_FreePromotionUnitCombats');
  });
});

describe('5CAM does not offer Trait_FreePromotions', () => {
  it('has no list, method or editor for it, and says why the table is left out', () => {
    expect(childTableSpec('Trait_FreePromotions')).toBeUndefined();
    expect(allChildTableSpecs().map((s) => s.table)).not.toContain('Trait_FreePromotions');
    expect(METHOD_CATALOG.flatMap((m) => m.tables)).not.toContain('Trait_FreePromotions');
    expect(tableCautions.Trait_FreePromotions?.why).toMatch(/never reads it/);
    expect(tableCautions.Trait_FreePromotions?.source).toBe('docs/reference/game-code/ability-and-improvement-lists.md#trait_freepromotions');
    // The route it points to says who never gets a promotion from it.
    expect(childTableSpec('Trait_FreePromotionUnitCombats')?.hint).toMatch(/Workers, Settlers and Great People have no type/);
  });
});

describe('a project that set it (migrateFormat13.ts, step 5)', () => {
  function project() {
    const p = newProject('Old Promotions', 'T', { typePrefix: 'OP' });
    const civ = newCivilization('Atlantis');
    const promo = newPromotion('Sea Legs');
    const own = componentTypeName('promotion', promo, 'OP');
    const kind = newUnitCombat('Marines');
    civ.lists = {
      ...civ.lists,
      Trait_FreePromotions: { added: [{ PromotionType: own }, { PromotionType: 'PROMOTION_DRILL_1' }], orderFirst: [{ PromotionType: own }] },
      Trait_FreePromotionUnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_DRILL_1' }] },
    };
    const trait = newTweak('Great Expanse changes');
    trait.area = 'trait';
    trait.row = { existing: 'TRAIT_GREAT_EXPANSE' };
    trait.lists = { Trait_FreePromotions: { added: [{ PromotionType: 'PROMOTION_SHOCK_1' }] } };
    p.components.push(civ, promo, kind, trait);
    return { p, own, ownKind: componentTypeName('unitCombat', kind, 'OP') };
  }

  it('gives the same promotions to every combat type, the game’s and this mod’s, keeping what was there, and says so', () => {
    const { p, own, ownKind } = project();
    const changed: string[] = [];
    const loaded = loadProject(JSON.parse(JSON.stringify(p)), [], changed);
    const civ = loaded.components.find((c) => isNew(c, 'civilization'))!;
    const trait = loaded.components.find((c) => c.area === 'trait')!;
    const every = [...DB_UNIT_COMBATS.map((u) => u.type), ownKind].sort();
    for (const c of [civ, trait]) expect(c.lists?.Trait_FreePromotions).toBeUndefined();
    const rows = civ.lists!.Trait_FreePromotionUnitCombats!.added!;
    for (const promotion of [own, 'PROMOTION_DRILL_1']) {
      expect(rows.filter((r) => r.PromotionType === promotion).map((r) => r.UnitCombatType).sort(), promotion).toEqual(every);
    }
    expect(rows).toHaveLength(2 * every.length);
    // A format-7 ability's own promotion asked for its file first; the rows that replace it ask the same.
    expect(civ.lists!.Trait_FreePromotionUnitCombats!.orderFirst).toEqual(every.map(() => expect.objectContaining({ PromotionType: own })));
    expect(trait.lists!.Trait_FreePromotionUnitCombats!.added!.map((r) => r.UnitCombatType).sort()).toEqual(every);
    expect(changed).toEqual([
      expect.stringMatching(/^“Atlantis”: “Every unit starts with a promotion” \(Sea Legs, Drill I\) did nothing: the game never reads that list\..*Workers, Settlers, Great People/),
      expect.stringMatching(/^“Great Expanse changes”: “Every unit starts with a promotion” \(Shock I\) did nothing/),
    ]);
    // Loading again changes nothing and says nothing.
    const again: string[] = [];
    expect(loadProject(JSON.parse(JSON.stringify(loaded)), [], again)).toEqual(loaded);
    expect(again).toEqual([]);
  });

  it('exports no Trait_FreePromotions row, and the promotions by combat type', () => {
    const { p, own } = project();
    const files = generateMod(loadProject(JSON.parse(JSON.stringify(p))) as ModProject).files;
    const all = files.map((f) => String(f.content)).join('\n');
    expect(all).not.toMatch(/Trait_FreePromotions\b/);
    expect(all).toMatch(new RegExp(`INSERT INTO Trait_FreePromotionUnitCombats[^;]*'${own}'`));
    expect(all).toContain('<Trait_FreePromotionUnitCombats>');
  });
});
