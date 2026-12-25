/**
 * Changes to the game (tweaks) on the game's own tables: every area's new rows and
 * columns run on the real all-DLC export and do what they say
 * (tests/support/civ5dbReal). The editor itself is tests/tweak-editor.test.tsx.
 */
import { describe, it, expect } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { generateMod } from '../src/core/generate';
import { realDb, rows, runOnRealDb } from './support/civ5dbReal';

function tweak(target: TweakTarget, targetType: string, patch: Partial<TweakComponent> = {}): TweakComponent {
  return { ...newTweak('My change'), area: target, row: { existing: targetType }, ...patch };
}
function projectWith(...components: TweakComponent[]): ModProject {
  const p = newProject('Tweaks', 'T');
  p.components.push(...components);
  return p;
}

describe('real-data dry run', () => {
  it('every area’s new rows and columns run on the game’s own tables and do what they say', () => {
    const p = projectWith(
      tweak('unit', 'UNIT_SWORDSMAN', { name: 'A', columns: { Combat: 12 }, texts: { Help: 'Stronger.' }, lists: { Unit_ResourceQuantityRequirements: { removed: [{ ResourceType: 'RESOURCE_IRON' }] } } }),
      tweak('improvement', 'IMPROVEMENT_FARM', { name: 'B', lists: { Improvement_Yields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] }, Improvement_TechYieldChanges: { added: [{ TechType: 'TECH_CHEMISTRY', YieldType: 'YIELD_FOOD', Yield: 1 }] } } }),
      tweak('technology', 'TECH_IRON_WORKING', { name: 'C', lists: { Technology_PrereqTechs: { removed: [{ PrereqTech: 'TECH_BRONZE_WORKING' }], added: [{ PrereqTech: 'TECH_MINING' }] } } }),
      tweak('specialist', 'SPECIALIST_MERCHANT', { name: 'D', columns: { GreatPeopleRateChange: 4 }, lists: { SpecialistYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }] } } }),
      tweak('terrain', 'TERRAIN_DESERT', { name: 'E', lists: { Terrain_Yields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] } } }),
      tweak('feature', 'FEATURE_FOREST', { name: 'F', columns: { Defense: 50 }, lists: { Feature_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 2 }] } } }),
      tweak('leader', 'LEADER_GANDHI', { name: 'G', columns: { Boldness: 9 }, lists: { Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 10 }] }, Leader_MajorCivApproachBiases: { added: [{ MajorCivApproachType: 'MAJOR_CIV_APPROACH_WAR', Bias: 8 }] } } }),
      tweak('trait', 'TRAIT_RAZE_AND_HORSES', { name: 'H', texts: { Description: 'More from pastures.' }, lists: { Trait_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_PASTURE', YieldType: 'YIELD_PRODUCTION', Yield: 2 }] } } }),
      tweak('policy', 'POLICY_ARISTOCRACY', { name: 'I', lists: { Policy_BuildingClassYieldChanges: { added: [{ BuildingClassType: 'BUILDINGCLASS_MONUMENT', YieldType: 'YIELD_CULTURE', YieldChange: 1 }] } } }),
      tweak('defines', '', { name: 'J', columns: { CITY_STRENGTH_DEFAULT: 1000, GOLDEN_AGE_LENGTH: 15 } })
    );
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(
      p,
      /^(Units|Unit_ResourceQuantityRequirements|Improvements|Improvement_Yields|Improvement_TechYieldChanges|Technologies|Technology_PrereqTechs|Specialists|SpecialistYields|Terrains|Terrain_Yields|Features|Feature_YieldChanges|Leaders|Leader_Flavors|Leader_MajorCivApproachBiases|Traits|Trait_ImprovementYieldChanges|Policies|Policy_BuildingClassYieldChanges|Defines|Buildings|BuildingClasses|Yields|Resources|Flavors)$/
    );
    expect(rows(db, "SELECT Combat FROM Units WHERE Type = 'UNIT_SWORDSMAN'")[0]!.Combat).toBe(12);
    expect(rows(db, "SELECT * FROM Unit_ResourceQuantityRequirements WHERE UnitType = 'UNIT_SWORDSMAN'")).toEqual([]);
    expect(rows(db, "SELECT Yield FROM Improvement_Yields WHERE ImprovementType = 'IMPROVEMENT_FARM' ORDER BY YieldType").map((r) => r.Yield)).toEqual([1, 1]);
    expect(rows(db, "SELECT PrereqTech FROM Technology_PrereqTechs WHERE TechType = 'TECH_IRON_WORKING'").map((r) => r.PrereqTech)).toEqual(['TECH_MINING']);
    expect(rows(db, "SELECT GreatPeopleRateChange FROM Specialists WHERE Type = 'SPECIALIST_MERCHANT'")[0]!.GreatPeopleRateChange).toBe(4);
    expect(rows(db, "SELECT Yield FROM SpecialistYields WHERE SpecialistType = 'SPECIALIST_MERCHANT' AND YieldType = 'YIELD_GOLD'").map((r) => r.Yield)).toEqual([3]);
    expect(rows(db, "SELECT Yield FROM Terrain_Yields WHERE TerrainType = 'TERRAIN_DESERT'").map((r) => r.Yield)).toEqual([1]);
    expect(rows(db, "SELECT Yield FROM Feature_YieldChanges WHERE FeatureType = 'FEATURE_FOREST' AND YieldType = 'YIELD_FOOD'").map((r) => r.Yield)).toEqual([2]);
    expect(rows(db, "SELECT Flavor FROM Leader_Flavors WHERE LeaderType = 'LEADER_GANDHI' AND FlavorType = 'FLAVOR_OFFENSE'").map((r) => r.Flavor)).toEqual([10]);
    expect(rows(db, "SELECT Bias FROM Leader_MajorCivApproachBiases WHERE LeaderType = 'LEADER_GANDHI' AND MajorCivApproachType = 'MAJOR_CIV_APPROACH_WAR'").map((r) => r.Bias)).toEqual([8]);
    expect(String(rows(db, "SELECT Description FROM Traits WHERE Type = 'TRAIT_RAZE_AND_HORSES'")[0]!.Description)).toMatch(/^TXT_KEY_.*5CAM_HELP$/);
    expect(rows(db, "SELECT Yield FROM Trait_ImprovementYieldChanges WHERE TraitType = 'TRAIT_RAZE_AND_HORSES'").map((r) => r.Yield)).toEqual([2]);
    expect(String(rows(db, "SELECT Value FROM Defines WHERE Name = 'CITY_STRENGTH_DEFAULT'")[0]!.Value)).toBe('1000');
  });
});

describe('a promotion’s "Needs one of these first" list, changed in place, on the real UnitPromotions', () => {
  // Sentry needs one of nine promotions; Siege one of four; Medic one of four.
  const SLOTS = Array.from({ length: 9 }, (_, i) => `PromotionPrereqOr${i + 1}`);
  const slots = (db: ReturnType<typeof runOnRealDb>, type: string) => {
    const [r] = rows(db, `SELECT ${SLOTS.join(', ')} FROM UnitPromotions WHERE Type = ?`, type);
    return Object.values(r!).filter((v) => v !== null && v !== '');
  };

  it('emptied clears all nine, a shorter list clears the rest, and an unchanged list writes nothing', () => {
    const p = projectWith(
      tweak('promotion', 'PROMOTION_SENTRY', { name: 'Emptied', ext: { noPrereqOr: true } }),
      tweak('promotion', 'PROMOTION_SIEGE', { name: 'Shorter', columns: { PromotionPrereqOr1: 'PROMOTION_SHOCK_1' } }),
      tweak('promotion', 'PROMOTION_MEDIC', { name: 'Unchanged', columns: { AdjacentTileHealChange: 10 } })
    );
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const sql = generateMod(p).files.filter((f) => f.path.startsWith('SQL/Tweak_'));
    expect(sql.find((f) => f.path.includes('Unchanged'))!.content).not.toContain('PromotionPrereqOr');
    const db = runOnRealDb(p, /^UnitPromotions$/);
    // Before: the game's lists, as the editor shows them.
    const game = realDb(/^UnitPromotions$/);
    expect(slots(game, 'PROMOTION_SENTRY').length).toBe(9);
    game.close();
    expect(slots(db, 'PROMOTION_SENTRY')).toEqual([]);
    expect(slots(db, 'PROMOTION_SIEGE')).toEqual(['PROMOTION_SHOCK_1']);
    expect(slots(db, 'PROMOTION_MEDIC')).toEqual(['PROMOTION_SHOCK_1', 'PROMOTION_DRILL_1', 'PROMOTION_SCOUTING_2', 'PROMOTION_SURVIVALISM_2']);
    expect(rows(db, "SELECT AdjacentTileHealChange FROM UnitPromotions WHERE Type = 'PROMOTION_MEDIC'")[0]!.AdjacentTileHealChange).toBe(10);
    // Another promotion with the same prerequisites is not touched.
    expect(slots(db, 'PROMOTION_MOBILITY').length).toBe(9);
    db.close();
    const words = generateMod(p).explain.flatMap((e) => e.details).join(' ');
    expect(words).toMatch(/Needs one of these first: Shock I or Drill I or .* → none/);
    expect(words).toMatch(/Needs one of these first: .* → Shock I/);
  });
});
