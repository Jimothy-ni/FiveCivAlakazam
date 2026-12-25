/**
 * Build actions. A new improvement's build keeps its base's
 * feature rules (less the features it is built on) and may change, remove or add to
 * them, take turns off with a technology, and cost gold; a change to a game build
 * action edits the game's. How the game applies each is in docs/reference/game-code/
 * (CvPlot::getBuildTime, CvPlayer::getBuildCost, CvPlayer::IsBuildBlockedByFeature).
 */
import { describe, expect, it } from 'vitest';
import { newImprovement, newProject, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { packageNeeds, validateProject } from '../src/core/validate';
import { childTableSpec, keptBaseRowsOf } from '../src/core/schema/childTables';
import { buildOfImprovement } from '../src/core/schema/childTables/builds';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import type { ImprovementComponent, ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { pickEdit } from './support/lists';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Builds', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);

function sawpit(): ImprovementComponent {
  const i = newImprovement('Sawpit');
  i.row = { ...i.row, new: 'IMPROVEMENT_FARM' };
  i.lists = { ...i.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
  i.ext.builderUnits = ['UNIT_WORKER'];
  return i;
}

describe('a new improvement’s build', () => {
  it('keeps its base build’s feature rules, less the features it is built on', () => {
    const spec = childTableSpec('BuildFeatures')!;
    expect(buildOfImprovement('IMPROVEMENT_FARM')).toBe('BUILD_FARM');
    // The Fishing Boats have two builds; the one that uses up the Work Boat is the one copied.
    expect(buildOfImprovement('IMPROVEMENT_FISHING_BOATS')).toBe('BUILD_FISHING_BOATS');
    const i = sawpit();
    expect(keptBaseRowsOf(spec, 'BUILD_FARM', { component: i }).map((r) => r.FeatureType).sort()).toEqual(['FEATURE_FOREST', 'FEATURE_JUNGLE', 'FEATURE_MARSH']);
    i.lists = { ...i.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
    expect(keptBaseRowsOf(spec, 'BUILD_FARM', { component: i }).map((r) => r.FeatureType).sort()).toEqual(['FEATURE_JUNGLE', 'FEATURE_MARSH']);
  });

  it('changes one, removes one, adds a quicker-with-technology line and a gold cost, on the real database', () => {
    const i = sawpit();
    i.ext.buildGoldCost = 25;
    i.lists = {
      BuildFeatures: { added: [{ FeatureType: 'FEATURE_FOREST', Remove: 1, Time: 200, Production: 30, Cost: 0, PrereqTech: 'TECH_MINING' }], removed: [{ FeatureType: 'FEATURE_MARSH' }] },
      Build_TechTimeChanges: { added: [{ TechType: 'TECH_THE_WHEEL', TimeChange: -200 }] },
    };
    const p = projectOf(i);
    expect(issuesOf(p, i.id).filter((x) => x.severity === 'error')).toEqual([]);
    expect(issuesOf(p, i.id).filter((x) => x.field === 'BuildFeatures' || x.field === 'Build_TechTimeChanges')).toEqual([]);
    const words = generateMod(p).explain.find((e) => e.title.includes('Sawpit'))!.details.join('\n');
    expect(words).toContain('2 Worker turns quicker with The Wheel');
    // The changed forest line is told against the Farm's.
    expect(words).toMatch(/Clears Forest, 4 Worker turns more, 20 production, with Mining → Clears Forest, 2 Worker turns more, 30 production, with Mining/);
    const db = runOnRealDb(p, /^(Improvements|Improvement_.*|Builds|BuildFeatures|Build_TechTimeChanges|Unit_Builds)$/);
    expect(rows(db, "SELECT FeatureType, Time, Production FROM BuildFeatures WHERE BuildType = 'BUILD_SAWPIT' ORDER BY FeatureType")).toEqual([
      { FeatureType: 'FEATURE_FOREST', Time: 200, Production: 30 },
      { FeatureType: 'FEATURE_JUNGLE', Time: 700, Production: 0 },
    ]);
    expect(rows(db, "SELECT TechType, TimeChange FROM Build_TechTimeChanges WHERE BuildType = 'BUILD_SAWPIT'")).toEqual([{ TechType: 'TECH_THE_WHEEL', TimeChange: -200 }]);
    expect(rows(db, "SELECT Cost FROM Builds WHERE Type = 'BUILD_SAWPIT'")).toEqual([{ Cost: 25 }]);
    // The Farm's own build is untouched.
    expect(rows(db, "SELECT COUNT(*) AS n FROM BuildFeatures WHERE BuildType = 'BUILD_FARM'")).toEqual([{ n: 3 }]);
    db.close();
  });

  it('warns for removing a rule the base build has not, and for a technology or production on a line that keeps the cover', () => {
    const i = sawpit();
    i.lists = {
      BuildFeatures: { added: [{ FeatureType: 'FEATURE_JUNGLE', Remove: 0, PrereqTech: 'TECH_BRONZE_WORKING' }], removed: [{ FeatureType: 'FEATURE_OASIS' }] },
    };
    const w = issuesOf(projectOf(i), i.id).filter((x) => x.field === 'BuildFeatures' && x.severity === 'warning').map((x) => x.message).join(' ');
    expect(w).toMatch(/has no “Oasis” in this list, so there is nothing to remove/);
    expect(w).toMatch(/the technology only counts for an entry that clears the cover/);
  });
});

describe('a change to a game build action', () => {
  it('is an area of its own, with the game’s builds to pick', () => {
    const info = tweakTargetInfo('build');
    expect(info.table).toBe('Builds');
    expect(info.types.has('BUILD_REMOVE_FOREST')).toBe(true);
    expect(info.childTables.map((t) => t.table).sort()).toEqual(['BuildFeatures', 'Build_TechTimeChanges']);
    expect(info.quickFields.map((f) => f.column)).toEqual(['Time', 'Cost', 'CostIncreasePerImprovement']);
  });

  it('makes clearing forests quicker and richer on the real database', () => {
    const c = newTweak('Faster chopping');
    c.area = 'build';
    c.row = { existing: 'BUILD_REMOVE_FOREST' };
    c.lists = { BuildFeatures: { added: [{ FeatureType: 'FEATURE_FOREST', Remove: 1, Time: 200, Production: 30, PrereqTech: 'TECH_MINING' }] } };
    c.columns = { Cost: 10 };
    const p = projectOf(c);
    expect(issuesOf(p, c.id).filter((x) => x.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Builds|BuildFeatures|Build_TechTimeChanges)$/);
    expect(rows(db, "SELECT Time, Production FROM BuildFeatures WHERE BuildType = 'BUILD_REMOVE_FOREST'")).toEqual([{ Time: 200, Production: 30 }]);
    expect(rows(db, "SELECT Cost FROM Builds WHERE Type = 'BUILD_REMOVE_FOREST'")).toEqual([{ Cost: 10 }]);
    db.close();
  });
});

describe('what a build clears, and how long it takes', () => {
  it('a new improvement built at once keeps its base build\'s cover rules with no extra time, on screen and in the game data', () => {
    const i = newImprovement('Star Garden');
    i.row = { ...i.row, new: 'IMPROVEMENT_FARM' };
    i.lists = { ...i.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    i.ext.builderUnits = ['UNIT_SCIENTIST'];
    const spec = childTableSpec('BuildFeatures')!;
    const kept = keptBaseRowsOf(spec, 'BUILD_FARM', { component: i });
    expect(kept.every((r) => r.Time === undefined)).toBe(true);
    const db = runOnRealDb(projectOf(i), /^(Improvements|Improvement_.*|Builds|BuildFeatures|Build_TechTimeChanges|Unit_Builds)$/);
    expect(rows(db, "SELECT DISTINCT Time FROM BuildFeatures WHERE BuildType = 'BUILD_STAR_GARDEN'")).toEqual([{ Time: null }]);
    db.close();
    // A time line added to it warns: a Great Person works 100 times slower.
    i.lists = { ...i.lists, BuildFeatures: { added: [{ FeatureType: 'FEATURE_FOREST', Remove: 1, Time: 300 }] } };
    expect(issuesOf(projectOf(i), i.id).filter((x) => x.field === 'BuildFeatures').map((x) => x.message).join(' ')).toMatch(/100 times slower/);
  });

  it('warns for a line that clears the cover the improvement is built on', () => {
    const i = sawpit();
    i.lists = { ...i.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
    i.lists = { ...i.lists, BuildFeatures: { added: [{ FeatureType: 'FEATURE_FOREST', Remove: 1 }] } };
    expect(issuesOf(projectOf(i), i.id).filter((x) => x.field === 'BuildFeatures').map((x) => x.message).join(' ')).toMatch(/takes away what it sits on/);
  });

  it('a change to a game build: work time on one that uses up its unit warns, and an expansion\'s build needs that expansion', () => {
    const c = newTweak('Slow academy');
    c.area = 'build';
    c.row = { existing: 'BUILD_ACADEMY' };
    c.columns = { Time: 200 };
    expect(issuesOf(projectOf(c), c.id).filter((x) => x.field === 'Time').map((x) => x.message).join(' ')).toMatch(/100 times slower/);
    const polder = newTweak('Cheaper polders');
    polder.area = 'build';
    polder.row = { existing: 'BUILD_POLDER' };
    polder.columns = { Cost: 0 };
    expect(issuesOf(projectOf(polder), polder.id).filter((x) => x.field === 'row')).toEqual([]);
    // The Polder is the Netherlands' (Gods & Kings only): the mod requires that expansion.
    expect(packageNeeds(projectOf(polder)).find((n) => n.package.id === 'godsAndKings')?.reasons.map((r) => r.words)).toEqual(['Cheaper polders: the build action it changes (Polder)']);
  });

  it('names the game\'s other actions plainly', () => {
    const labels = tweakTargetInfo('build').groups.flatMap((g) => g.options.map((o) => o.label));
    expect(labels).toContain('Remove road or railroad');
    expect(labels).toContain('Repair a pillaged tile');
  });

  it('work time is judged by who builds it: the Work Boat works as fast as a Worker, a Great Person 100 times slower', () => {
    const boats = newTweak('Slower boats');
    boats.area = 'build';
    boats.row = { existing: 'BUILD_FISHING_BOATS' };
    boats.columns = { Time: 200 };
    expect(issuesOf(projectOf(boats), boats.id).filter((x) => x.field === 'Time')).toEqual([]);
    const i = sawpit();
    i.ext.builderUnits = ['UNIT_WORKER', 'UNIT_ENGINEER'];
    const w = issuesOf(projectOf(i), i.id).filter((x) => x.field === 'ext.builderUnits' && x.severity === 'warning').map((x) => x.message).join(' ');
    expect(w).toMatch(/built the Worker’s way, with 7 Worker turns of work: Great Engineer works 100 times slower than a Worker/);
    expect(w).toMatch(/Build it the way the Academy is built, or leave that unit out of its builders\./);
  });

  it('removing a cover rule the copy already leaves out says so', () => {
    const i = sawpit();
    i.lists = { ...i.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
    i.lists = { ...i.lists, BuildFeatures: { removed: [{ FeatureType: 'FEATURE_FOREST' }] } };
    expect(issuesOf(projectOf(i), i.id).filter((x) => x.field === 'BuildFeatures').map((x) => x.message).join(' ')).toMatch(/“Forest” is not kept from the item it is based on in the first place/);
  });
});

