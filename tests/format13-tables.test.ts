/**
 * "Tables first, Lua last": an effect during play the game's tables give is a table edit. A
 * project of the development formats (or format 12) whose rule is exactly what a table holds loads as that table edit
 * (src/core/migrateFormat13.ts), said in the notice; this checks each one on the real database, row by row, with no
 * script left.
 */
import { describe, expect, it } from 'vitest';
import { newCivilization, newFreeBonusBuilding, newProject, newPromotion } from '../src/core/factory';
import { loadProject } from '../src/core/migrate';
import { generateMod } from '../src/core/generate';
import type { GameplayRule } from '../src/core/gameplay';
import type { CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import { rows } from './support/civ5dbReal';
import { gameplayIssues } from './support/gameplayIssues';

/** A development-format file holding one civilization with one rule and its bonus item. */
function dev(rule: Record<string, unknown> & { kind: string }, bonus: ModComponent): ModProject {
  const p = newProject('Tables', 'Me', { typePrefix: 'TF' });
  const civ = newCivilization('Atlantis');
  civ.ext.ability.name = 'Sea Lore';
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
  civ.lists = { Civilization_CityNames: { added: [{ CityName: 'Atoll' }] } };
  civ.ext.gameplayRules = [{ id: 'r', target: bonus.id, ...rule } as unknown as GameplayRule];
  p.components.push(civ, bonus);
  return { ...JSON.parse(JSON.stringify(p)), formatVersion: 13 } as ModProject;
}

function onRealDb<T>(project: ModProject, read: (q: (sql: string) => Record<string, unknown>[]) => T): T {
  const files = modUpdateFiles(project);
  const db = freshRealDb(replacedTexts(files));
  try {
    expect(applyUpdateFiles(db, files)).toEqual([]);
    return read((sql) => rows(db, sql));
  } finally {
    db.close();
  }
}

const loaded = (p: ModProject) => {
  const changed: string[] = [];
  const project = loadProject(p, [], changed);
  expect(project.components[0]!.ext).not.toHaveProperty('gameplayRules');
  expect(generateMod(project).files.some((f) => f.gameplay)).toBe(false);
  expect(gameplayIssues(project)).toEqual([]);
  return { project, changed };
};

describe('a rule the game’s tables give becomes that table edit, on the real database', () => {
  it('"Know a technology": the free building in every city, its yields switched on by the technology', () => {
    const hall = newFreeBonusBuilding('Star Hall', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 2 }, { YieldType: 'YIELD_CULTURE', Yield: 1 }] } });
    const { project, changed } = loaded(dev({ kind: 'technology', tech: 'TECH_ASTRONOMY' }, hall));
    expect(changed).toEqual([expect.stringContaining('start with Astronomy')]);
    const state = onRealDb(project, (q) => ({
      trait: q("SELECT FreeBuilding FROM Traits WHERE Type = 'TRAIT_TF_SEA_LORE'"),
      building: q("SELECT Type, EnhancedYieldTech, GoldMaintenance FROM Buildings WHERE Type = 'BUILDING_TF_STAR_HALL'"),
      enhanced: q("SELECT YieldType, Yield FROM Building_TechEnhancedYieldChanges WHERE BuildingType = 'BUILDING_TF_STAR_HALL' ORDER BY YieldType"),
      flat: q("SELECT * FROM Building_YieldChanges WHERE BuildingType = 'BUILDING_TF_STAR_HALL'"),
    }));
    expect(state).toEqual({
      trait: [{ FreeBuilding: 'BUILDING_TF_STAR_HALL' }],
      building: [{ Type: 'BUILDING_TF_STAR_HALL', EnhancedYieldTech: 'TECH_ASTRONOMY', GoldMaintenance: 0 }],
      enhanced: [{ YieldType: 'YIELD_CULTURE', Yield: 1 }, { YieldType: 'YIELD_SCIENCE', Yield: 2 }],
      flat: [],
    });
  });

  it('"Reach population milestones" with Gold: yields per citizen on the free building, the cap gone and said', () => {
    const bank = newFreeBonusBuilding('Tally House', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] } });
    const { project, changed } = loaded(dev({ kind: 'population', step: 4, cap: 3 }, bank));
    expect(changed).toEqual([expect.stringMatching(/any more \(it was 3\).*1 for every 4 citizens is now 0\.25 for each citizen/)]);
    const state = onRealDb(project, (q) => ({
      trait: q("SELECT FreeBuilding FROM Traits WHERE Type = 'TRAIT_TF_SEA_LORE'"),
      perPop: q("SELECT YieldType, Yield FROM Building_YieldChangesPerPop WHERE BuildingType = 'BUILDING_TF_TALLY_HOUSE'"),
      flat: q("SELECT * FROM Building_YieldChanges WHERE BuildingType = 'BUILDING_TF_TALLY_HOUSE'"),
    }));
    expect(state).toEqual({ trait: [{ FreeBuilding: 'BUILDING_TF_TALLY_HOUSE' }], perPop: [{ YieldType: 'YIELD_GOLD', Yield: 25 }], flat: [] });
  });

  it('"Reach population milestones" with Culture stays a script: the game never adds Culture per citizen', () => {
    const hall = newFreeBonusBuilding('Assembly Hall', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 1 }] } });
    const changed: string[] = [];
    const project = loadProject(dev({ kind: 'population', step: 5, cap: 3 }, hall), [], changed);
    expect(changed).toEqual([]);
    expect((project.components[0] as CivilizationComponent).ext.gameplayRules).toHaveLength(1);
    expect(generateMod(project).files.some((f) => f.gameplay)).toBe(true);
  });

  it('"Count worked or assigned improvements": the ability’s yields from worked improvements', () => {
    const b = newFreeBonusBuilding('Pasture Bonus', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_FAITH', Yield: 1 }] } });
    const { project, changed } = loaded(dev({ kind: 'worked', improvement: 'IMPROVEMENT_PASTURE', extraImprovements: ['IMPROVEMENT_CAMP'], cap: 4, assigned: true }, b));
    expect(changed).toEqual([expect.stringMatching(/any more \(it was 4\)\. Tiles with no citizen on them no longer count/)]);
    const got = onRealDb(project, (q) => q("SELECT ImprovementType, YieldType, Yield FROM Trait_ImprovementYieldChanges WHERE TraitType = 'TRAIT_TF_SEA_LORE' ORDER BY ImprovementType"));
    expect(got).toEqual([
      { ImprovementType: 'IMPROVEMENT_CAMP', YieldType: 'YIELD_FAITH', Yield: 1 },
      { ImprovementType: 'IMPROVEMENT_PASTURE', YieldType: 'YIELD_FAITH', Yield: 1 },
    ]);
  });

  it('"Move a combat unit onto team land": strength in your lands, started with by every combat type', () => {
    const guard = newPromotion('Home Guard');
    guard.columns = { CombatPercent: 15, CannotBeChosen: true };
    const { project, changed } = loaded(dev({ kind: 'territory' }, guard));
    expect(changed).toEqual([expect.stringContaining('open to you')]);
    const state = onRealDb(project, (q) => ({
      promotion: q("SELECT FriendlyLandsModifier, CombatPercent, CannotBeChosen FROM UnitPromotions WHERE Type = 'PROMOTION_TF_HOME_GUARD'"),
      combats: q("SELECT COUNT(*) AS n FROM Trait_FreePromotionUnitCombats WHERE TraitType = 'TRAIT_TF_SEA_LORE' AND PromotionType = 'PROMOTION_TF_HOME_GUARD'"),
      all: q('SELECT COUNT(*) AS n FROM UnitCombatInfos'),
    }));
    expect(state.promotion).toEqual([{ FriendlyLandsModifier: 15, CombatPercent: 0, CannotBeChosen: 1 }]);
    expect(state.combats[0]!.n).toBe(state.all[0]!.n);
  });

  it('keeps a rule whose bonus holds more than the table can, still running as a script, and says why', () => {
    const hall = newFreeBonusBuilding('Star Hall', { Building_YieldChanges: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 2 }] } });
    hall.columns = { ...hall.columns, Happiness: 1 };
    const changed: string[] = [];
    const project = loadProject(dev({ kind: 'technology', tech: 'TECH_ASTRONOMY' }, hall), [], changed);
    expect(changed).toEqual([]);
    expect(generateMod(project).files.some((f) => f.gameplay)).toBe(true);
    expect(gameplayIssues(project)).toMatchObject([{ severity: 'warning', message: expect.stringContaining('Yields once a technology is known') }]);
    // A change to a game civilization keeps its rules: its ability is another row.
    const civ = project.components[0] as CivilizationComponent;
    expect(civ.ext.ability.columns.FreeBuilding).toBeUndefined();
  });
});

describe('the file as it was is kept beside the project, once', () => {
  it('a format 14 file and a format 13 file are upgraded as older ones, each kept once (format 15)', async () => {
    const { mkdtemp, readFile, rm, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { PROJECT_FILE, readProjectAt, writeProjectFileAtomic } = await import('../src/main/projectFiles');
    const dir = await mkdtemp(join(tmpdir(), '5cam-format13-'));
    try {
      const file = join(dir, PROJECT_FILE);
      const fourteen = await readFile(join(__dirname, 'fixtures/format-history/dev/v14.5cam.json'), 'utf8');
      await writeFile(file, fourteen);
      const opened = await readProjectAt(file);
      expect(opened.upgraded).toMatchObject({ from: 14, copy: `${PROJECT_FILE}.format14`, changed: [expect.stringContaining('Great Person effect')] });
      await writeProjectFileAtomic(dir, opened.project);
      expect(await readFile(`${file}.format14`, 'utf8')).toBe(fourteen);
      expect((await readProjectAt(file)).upgraded).toBeUndefined();

      // The same as a format 13 file (0.3.0 to 0.4.1): older than format 15, so upgraded the same way, what the
      // loader changed said, and the file kept once.
      const thirteen = JSON.stringify({ ...JSON.parse(fourteen), formatVersion: 13 }, null, 2);
      await rm(`${file}.format14`);
      await writeFile(file, thirteen);
      const again = await readProjectAt(file);
      expect(again.upgraded).toMatchObject({ from: 13, copy: `${PROJECT_FILE}.format13`, changed: [expect.stringContaining('Great Person effect')] });
      await writeProjectFileAtomic(dir, again.project);
      expect(await readFile(`${file}.format13`, 'utf8')).toBe(thirteen);
      await writeProjectFileAtomic(dir, again.project);
      expect(await readFile(`${file}.format13`, 'utf8')).toBe(thirteen);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
