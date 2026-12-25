/**
 * A civilization's preferred religion, and names like a game religion's. The
 * game's code: docs/reference/game-code/religions-great-works-routes.md, Part 1 and "Religions".
 */
import { describe, expect, it } from 'vitest';
import { civilizationStart, duplicateComponent, newBelief, newGreatWork, newProject, newReligion, newTweak, newUnit } from '../src/core/factory';
import { validateProject, validateProjectWithNeeds } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { buildMod, ExportValidationError } from '../src/core/build';
import { RELIGION_FOUNDING_WORDS, religionUsed } from '../src/core/schema/religions';
import type { ModComponent, ModProject, PackageId } from '../src/core/types';

const projectOf = (opts: { typePrefix?: string } = {}, ...cs: ModComponent[]): ModProject => {
  const p = newProject('Faiths', 'T', opts);
  p.components.push(...cs);
  return p;
};
const issues = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id);

describe('a missing AI religion preference', () => {
  const preferenceIssues = (p: ModProject) => validateProject(p).filter(i => i.field === 'Civilization_Religions');

  it('warns without changing exports or borrowing a preference from Looks like', () => {
    const [civ] = civilizationStart('Islanders');
    civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
    const p = projectOf({}, civ);
    expect(preferenceIssues(p)).toMatchObject([{ severity: 'warning', componentId: civ.id, message: expect.stringContaining('Preferred religion') }]);
    const xml = buildMod(p, () => Buffer.alloc(0)).files.find(f => f.path.startsWith('XML/Civ_'))!;
    expect(String(xml.content)).not.toContain('Civilization_Religions');
    const copy = duplicateComponent(civ);
    expect(preferenceIssues(projectOf({}, copy))).toMatchObject([{ componentId: copy.id }]);
    civ.lists = { ...civ.lists, Civilization_Religions: { added: [{ ReligionType: 'RELIGION_TAOISM' }] } };
    expect(preferenceIssues(projectOf({}, duplicateComponent(civ)))).toEqual([]);
  });

  it('judges the final preference after removing and restoring a game civilization’s row', () => {
    const t = newTweak('America');
    t.area = 'civilization';
    t.row = { existing: 'CIVILIZATION_AMERICA' };
    expect(preferenceIssues(projectOf({}, t))).toEqual([]);
    t.lists = { Civilization_Religions: { added: [], removed: [{ ReligionType: 'RELIGION_PROTESTANTISM' }] } };
    expect(preferenceIssues(projectOf({}, t))).toMatchObject([{ severity: 'warning', componentId: t.id }]);
    const repair = newTweak('Restore preference');
    repair.area = t.area;
    repair.row = t.row;
    repair.lists = { Civilization_Religions: { added: [{ ReligionType: 'RELIGION_ISLAM' }] } };
    expect(preferenceIssues(projectOf({}, t, repair))).toEqual([]);
  });
});

describe('a change to a game civilization preferring this mod’s religion', () => {
  it('kept beside the game’s row, the game reads its own (lowest number): a warning naming it', () => {
    const r = newReligion('Fen Faith');
    const t = newTweak('America changes');
    t.area = 'civilization';
    t.row = { existing: 'CIVILIZATION_AMERICA' };
    t.lists = { Civilization_Religions: { added: [{ ReligionType: 'RELIGION_FEN_FAITH' }] } };
    const w = issues(projectOf({}, r, t), t).find((i) => i.field === 'Civilization_Religions');
    expect(w?.severity).toBe('warning');
    expect(w?.message).toMatch(/the game reads only one: Protestantism, the one with the lowest number/);
    // Replacing the game's row (what the one choice now does) leaves one: no warning.
    t.lists = { Civilization_Religions: { added: [{ ReligionType: 'RELIGION_FEN_FAITH' }], removed: [{ ReligionType: 'RELIGION_PROTESTANTISM' }] } };
    expect(issues(projectOf({}, r, t), t).filter((i) => i.field === 'Civilization_Religions')).toEqual([]);
  });

  it('of two religions of this mod, the first written is the one used', () => {
    const p = projectOf({}, newReligion('Fen Faith'), newReligion('Sun Path'));
    expect(religionUsed(['RELIGION_SUN_PATH', 'RELIGION_FEN_FAITH'], p, '')?.name).toBe('Fen Faith');
    expect(religionUsed(['RELIGION_SUN_PATH', 'RELIGION_TAOISM'], p, '')?.name).toBe('Taoism');
  });
});

describe('words', () => {
  it('the founding screen sorts by text key: a new one is among the game’s own', () => {
    const r = newReligion('Fen Faith');
    const d = generateMod(projectOf({}, r)).explain.find((e) => e.componentId === r.id)!.details.join(' ');
    expect(d).toMatch(/among the game’s own in the founding screen’s row of symbols/);
    expect(d).not.toMatch(/after the game’s own in the founding screen/);
  });

  it('a computer player falls back on an unpreferred religion once its own is taken', () => {
    expect(RELIGION_FOUNDING_WORDS).toContain('If that religion is taken');
    expect(RELIGION_FOUNDING_WORDS).not.toContain('or it has none');
  });
});

describe('a name like a game religion’s, whatever the prefix', () => {
  it('warns on Buddhism and Pantheon with a prefix, on the name box', () => {
    for (const name of ['Buddhism', 'pantheon']) {
      const r = newReligion(name);
      const w = issues(projectOf({ typePrefix: 'ABC' }, r), r).find((i) => i.field === 'name');
      expect(w?.message, name).toMatch(/named like the game’s own (Buddhism|Pantheon), so players would see two religions of that name/);
    }
    const ok = newReligion('Fen Faith');
    expect(issues(projectOf({ typePrefix: 'ABC' }, ok), ok).filter((i) => i.field === 'name')).toEqual([]);
  });
});

describe('the expansions a religion and a Great Work need', () => {
  // Each is a reason in packageNeeds, through the one package check
  // (validate/index.ts checkPackage), and a warning only when every package that has it is chosen as Don’t require.
  it('is recorded as a belief’s base is: Gods & Kings or Brave New World for a religion, Brave New World for a Great Work', () => {
    const p = projectOf({}, newReligion('Fen Faith'), newGreatWork('Saga'), newBelief('Fen Belief'));
    const [r, g] = p.components;
    const reasons = (q: ModProject, id: PackageId) => validateProjectWithNeeds(q).needs.find((n) => n.package.id === id)?.reasons ?? [];
    expect(reasons(p, 'braveNewWorld')).toEqual(
      expect.arrayContaining([
        { componentId: r!.id, field: 'name', words: 'Fen Faith: a religion' },
        { componentId: g!.id, field: 'GreatWorkClassType', words: 'Saga: a Great Work' },
      ])
    );
    // One reason for a Great Work: its kind's own column records none beside it.
    expect(reasons(p, 'braveNewWorld').filter((x) => x.componentId === g!.id)).toHaveLength(1);
    p.properties.packages = { godsAndKings: 'dontRequire', braveNewWorld: 'dontRequire' };
    const rel = issues(p, r!).find((i) => /comes with/.test(i.message))!;
    expect(rel.message).toMatch(/a religion comes with Brave New World or Gods and Kings, which you chose not to require .* Choose Automatic there to require it/);
    expect(rel.field).toBe('name');
    const gw = issues(p, g!).find((i) => /comes with/.test(i.message))!;
    expect(gw.message).toMatch(/a Great Work comes with Brave New World, which you chose not to require .* Choose Automatic there to require it/);
    expect(gw.field).toBe('GreatWorkClassType');
    p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
    expect(validateProject(p).filter((i) => /comes with/.test(i.message))).toEqual([]);
  });

  it('a religion needs either expansion: a default project (Brave New World) gives no warning, Gods & Kings alone none either', () => {
    const r = newReligion('Fen Faith');
    const p = projectOf({}, r);
    expect(p.properties.packages?.braveNewWorld).toBe('require');
    expect(issues(p, r).filter((i) => /comes with/.test(i.message))).toEqual([]);
    p.properties.packages = { braveNewWorld: 'dontRequire', godsAndKings: 'require' };
    expect(issues(p, r).filter((i) => /comes with/.test(i.message))).toEqual([]);
    // Brave New World turned off and Gods & Kings left Automatic: the religion requires Gods & Kings, naming the other.
    p.properties.packages = { braveNewWorld: 'dontRequire' };
    const gk = validateProjectWithNeeds(p).needs.find((n) => n.package.id === 'godsAndKings')!;
    expect(gk.reasons).toEqual([{ componentId: r.id, field: 'name', words: 'Fen Faith: a religion (or Brave New World: choose Always require there instead)', instead: ['braveNewWorld'] }]);
    // A Great Work stays Brave New World only.
    const g = newGreatWork('Saga');
    const q = projectOf({}, g);
    q.properties.packages = { braveNewWorld: 'dontRequire', godsAndKings: 'require' };
    expect(issues(q, g).map((i) => i.message).join()).toMatch(/a Great Work comes with Brave New World, which you chose not to require/);
  });
});

describe('a first export a clash stops does not say the name was fixed', () => {
  it('says to rename it, as nothing was exported yet', () => {
    const u = newUnit('Warrior');
    u.row = { new: 'UNIT_WARRIOR' };
    const p = projectOf({}, u);
    let thrown: unknown;
    try {
      buildMod(p, () => Buffer.alloc(0));
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ExportValidationError);
    const msg = (thrown as ExportValidationError).message;
    expect(msg).toMatch(/already uses/);
    expect(msg).not.toMatch(/fixed when the mod was first exported/);
    // Nothing was frozen on the project.
    expect(p.components[0]!.dbName).toBeUndefined();
  });
});
