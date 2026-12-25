/**
 * The game's policy branches and ideologies, changeable
 * but never new (docs/reference/game-code/policy-branches.md). The area's
 * columns and the reasons for the rest; "Opening it closes these branches", a
 * two-way list written for both branches; and the traps the game's code shows.
 */
import { describe, expect, it } from 'vitest';
import { newPolicy, newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { childRowTables } from '../src/core/generate/childRows';
import { childTableSpec } from '../src/core/schema/childTables';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { withChangeHelp } from './support/changeTexts';
import { TABLE_FIELDS, columnSpec } from '../src/core/schema/tableFields';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import type { ModComponent, ModProject, TweakComponent } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Branches', 'Test');
  p.components.push(...components);
  return p;
};
const branch = (type: string, patch: Partial<TweakComponent> = {}): TweakComponent => ({ ...newTweak(`${type} change`), name: `${type} change`, area: 'policyBranch', row: { existing: type }, ...patch });
const issuesOf = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id);
const on = (p: ModProject, c: ModComponent, field: string, severity?: 'error' | 'warning') =>
  issuesOf(p, c).filter((i) => (i.field === field || i.field?.startsWith(`${field}#`)) && (!severity || i.severity === severity));
const words = (p: ModProject, c: ModComponent, field: string, severity?: 'error' | 'warning') =>
  on(p, c, field, severity)
    .map((i) => i.message)
    .join(' ');
const closes = (...types: string[]) => ({ PolicyBranch_Disables: { added: types.map((t) => ({ PolicyBranchDisable: t })) } });

describe('the policy branch area', () => {
  it('is a change to the game, over the twelve game rows, grouped branches then ideologies', () => {
    const info = tweakTargetInfo('policyBranch');
    expect(info.table).toBe('PolicyBranchTypes');
    expect(info.areaLabel).toBe('Policy branch or ideology');
    expect(info.groups.map((g) => g.label)).toEqual(['Policy branches', 'Ideologies']);
    expect(info.groups[0]!.options).toHaveLength(9);
    expect(info.groups[1]!.options.map((o) => o.label)).toEqual(['Freedom', 'Order', 'Autocracy']);
    expect(info.childTables).toEqual([{ table: 'PolicyBranch_Disables', tab: 'closes' }]);
    expect(info.textColumn).toBe('Description');
    expect(info.helpColumn).toBe('Help');
  });

  it('offers every column the game reads, and leaves out the rest with a reason', () => {
    const info = tweakTargetInfo('policyBranch');
    const all = (DB_TABLE_COLUMNS.PolicyBranchTypes ?? []).filter((c) => c !== 'ID' && c !== 'Type');
    const placed = new Set([...info.columns, ...info.hidden.map((h) => h.column)]);
    expect(all.filter((c) => !placed.has(c))).toEqual([]);
    expect(info.columns.filter((c) => info.hidden.some((h) => h.column === c))).toEqual([]);
    // Its leader title is a text of a change (SocialPolicyPopup.lua 263-269).
    expect(info.hidden.map((h) => h.column).sort()).toEqual(['Civilopedia', 'PurchaseByLevel', 'Strategy']);
    // The table's own words say the same.
    expect(TABLE_FIELDS.PolicyBranchTypes!.hidden).toEqual(info.hidden);
    for (const h of info.hidden) expect(h.reason.length, h.column).toBeGreaterThan(30);
    expect(info.hidden.find((h) => h.column === 'PurchaseByLevel')!.reason).toMatch(/makes a branch an ideology/);
    expect(info.textColumns?.find((t) => t.column === 'Title')?.blanks).toEqual({ '[leader]': '{1_PlayerName:textkey}', '[civilization]': '{2_CivName:textkey}' });
  });

  it('words the settings truly: ideology timing, the first free policy, one group, the no-policies option', () => {
    expect(columnSpec('PolicyBranchTypes', 'EraPrereq')!.spec.hint).toMatch(/does not change when it can be chosen/);
    expect(columnSpec('PolicyBranchTypes', 'FirstAdopterFreePolicies')!.spec.hint).toMatch(/the first one pays for opening the branch itself/);
    expect(columnSpec('PolicyBranchTypes', 'AIMutuallyExclusive')!.spec.hint).toMatch(/one group for the whole game, not pairs/);
    expect(columnSpec('PolicyBranchTypes', 'AIDelayNoCulture')!.spec.label).toBe('Policies are switched off');
    // A finishing bonus may be none; an opening bonus may not.
    expect(columnSpec('PolicyBranchTypes', 'FreeFinishingPolicy')!.spec).toHaveProperty('noneLabel');
    expect(columnSpec('PolicyBranchTypes', 'FreePolicy')!.spec).not.toHaveProperty('noneLabel');
    expect(columnSpec('PolicyBranchTypes', 'EraPrereq')!.spec).not.toHaveProperty('noneLabel');
  });
});

describe('"Opening it closes these branches", written both ways', () => {
  it('is a two-way list only a change to the game writes', () => {
    const spec = childTableSpec('PolicyBranch_Disables')!;
    expect(spec.kinds).toEqual(['tweak']);
    expect(spec.twoWay?.column).toBe('PolicyBranchDisable');
    expect(spec.hint).toMatch(/2 turns of anarchy/);
    expect(spec.hint).toMatch(/Computer players ignore this list/);
  });

  it('Tradition closing Liberty, with Tradition opening from the Classical era, runs on the real database with both rows', () => {
    const tradition = branch('POLICY_BRANCH_TRADITION', { columns: { EraPrereq: 'ERA_CLASSICAL', AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_LIBERTY') });
    const liberty = branch('POLICY_BRANCH_LIBERTY', { columns: { AIMutuallyExclusive: 1 } });
    const p = projectOf(tradition, liberty);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(PolicyBranchTypes|PolicyBranch_Disables)$/);
    expect(rows(db, "SELECT EraPrereq, AIMutuallyExclusive FROM PolicyBranchTypes WHERE Type = 'POLICY_BRANCH_TRADITION'")).toEqual([{ EraPrereq: 'ERA_CLASSICAL', AIMutuallyExclusive: 1 }]);
    expect(rows(db, 'SELECT PolicyBranchType, PolicyBranchDisable FROM PolicyBranch_Disables ORDER BY PolicyBranchType')).toEqual([
      { PolicyBranchType: 'POLICY_BRANCH_LIBERTY', PolicyBranchDisable: 'POLICY_BRANCH_TRADITION' },
      { PolicyBranchType: 'POLICY_BRANCH_TRADITION', PolicyBranchDisable: 'POLICY_BRANCH_LIBERTY' },
    ]);
    db.close();
  });

  it('both branches writing the same pair leave one row each way, and removing removes both', () => {
    const tradition = branch('POLICY_BRANCH_TRADITION', { columns: { AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_LIBERTY') });
    const liberty = branch('POLICY_BRANCH_LIBERTY', { columns: { AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_TRADITION') });
    const db = runOnRealDb(projectOf(tradition, liberty), /^(PolicyBranchTypes|PolicyBranch_Disables)$/);
    expect(rows(db, 'SELECT COUNT(*) AS n FROM PolicyBranch_Disables')).toEqual([{ n: 2 }]);
    db.close();
    const undo = branch('POLICY_BRANCH_HONOR', { lists: { PolicyBranch_Disables: { removed: [{ PolicyBranchDisable: 'POLICY_BRANCH_PIETY' }] } } });
    const sql = generateMod(projectOf(undo)).files.find((f) => f.path.includes('Tweak_'))!.content;
    expect(sql).toMatch(/DELETE FROM PolicyBranch_Disables WHERE PolicyBranchType = 'POLICY_BRANCH_HONOR' AND PolicyBranchDisable = 'POLICY_BRANCH_PIETY';/);
    expect(sql).toMatch(/DELETE FROM PolicyBranch_Disables WHERE PolicyBranchType = 'POLICY_BRANCH_PIETY' AND PolicyBranchDisable = 'POLICY_BRANCH_HONOR';/);
  });

  it('the preview says which branches it closes, that it is both ways, and the new era in words', () => {
    const tradition = branch('POLICY_BRANCH_TRADITION', { columns: { EraPrereq: 'ERA_CLASSICAL', FreeFinishingPolicy: 'POLICY_HONOR_FINISHER' }, lists: closes('POLICY_BRANCH_LIBERTY') });
    const details = generateMod(projectOf(tradition)).explain.find((e) => e.title === `Change to the game: ${tradition.name}`)!.details.join(' ');
    expect(details).toContain('Opening it closes these branches: Liberty');
    expect(details).toContain('Written both ways: the same for the other branch');
    expect(details).toContain('Era needed: none → Classical');
    expect(details).toContain('Finishing bonus: Tradition finishing bonus → Honor finishing bonus');
  });

  it('naming the branch itself, naming an ideology, or a change to an ideology is an error', () => {
    const self = branch('POLICY_BRANCH_HONOR', { columns: { AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_HONOR') });
    expect(words(projectOf(self), self, 'PolicyBranch_Disables', 'error')).toMatch(/cannot name itself/);
    const ideology = branch('POLICY_BRANCH_HONOR', { columns: { AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_FREEDOM') });
    expect(words(projectOf(ideology), ideology, 'PolicyBranch_Disables', 'error')).toMatch(/Freedom is an ideology/);
    const fromIdeology = branch('POLICY_BRANCH_ORDER', { lists: closes('POLICY_BRANCH_HONOR') });
    expect(words(projectOf(fromIdeology), fromIdeology, 'PolicyBranch_Disables', 'error')).toMatch(/Order is an ideology/);
  });

  it('warns while the pair is not kept apart for computer players, and names the branches to set', () => {
    const tradition = branch('POLICY_BRANCH_TRADITION', { lists: closes('POLICY_BRANCH_LIBERTY') });
    const text = words(projectOf(tradition), tradition, 'PolicyBranch_Disables', 'warning');
    expect(text).toMatch(/computer players ignore this list/);
    expect(text).toMatch(/for Tradition and Liberty/);
    tradition.columns = { AIMutuallyExclusive: 1 };
    expect(words(projectOf(tradition), tradition, 'PolicyBranch_Disables', 'warning')).toMatch(/for Liberty\./);
    const liberty = branch('POLICY_BRANCH_LIBERTY', { columns: { AIMutuallyExclusive: 1 } });
    expect(on(projectOf(tradition, liberty), tradition, 'PolicyBranch_Disables', 'warning')).toEqual([]);
    // Liberty closes no branch of its own, but Tradition's row closes it both ways: no warning there.
    expect(on(projectOf(tradition, liberty), liberty, 'PolicyBranch_Disables')).toEqual([]);
  });

  it('computer players kept apart with no branch closed warns; one group that players may mix warns', () => {
    const alone = branch('POLICY_BRANCH_HONOR', { columns: { AIMutuallyExclusive: 1 } });
    expect(words(projectOf(alone), alone, 'PolicyBranch_Disables', 'warning')).toMatch(/closes no branch/);
    const tradition = branch('POLICY_BRANCH_TRADITION', { columns: { AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_LIBERTY') });
    const liberty = branch('POLICY_BRANCH_LIBERTY', { columns: { AIMutuallyExclusive: 1 } });
    const honor = branch('POLICY_BRANCH_HONOR', { columns: { AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_PIETY') });
    const piety = branch('POLICY_BRANCH_PIETY', { columns: { AIMutuallyExclusive: 1 } });
    expect(words(projectOf(tradition, liberty, honor, piety), tradition, 'AIMutuallyExclusive', 'warning')).toMatch(/only one group/);
    expect(on(projectOf(tradition, liberty), tradition, 'AIMutuallyExclusive')).toEqual([]);
  });
});

describe('the traps of a change to a branch', () => {
  it('an opening or finishing bonus that has a branch of its own is an error', () => {
    const other = branch('POLICY_BRANCH_TRADITION', { columns: { FreePolicy: 'POLICY_REPUBLIC' } });
    expect(words(projectOf(other), other, 'FreePolicy', 'error')).toMatch(/policy of Liberty: as a bonus of Tradition it would be had without Liberty being open/);
    const own = branch('POLICY_BRANCH_TRADITION', { columns: { FreeFinishingPolicy: 'POLICY_ARISTOCRACY' } });
    expect(words(projectOf(own), own, 'FreeFinishingPolicy', 'error')).toMatch(/so it is never given/);
    // A policy of this mod given a branch counts too.
    const mine = { ...newPolicy('Grand Finale'), columns: { PolicyBranchType: 'POLICY_BRANCH_HONOR' } } as ModComponent;
    const p = projectOf(mine);
    const finale = branch('POLICY_BRANCH_HONOR', { columns: { FreeFinishingPolicy: componentTypeName('policy', mine, normalizeTypePrefix(p.properties.typePrefix)) } });
    p.components.push(finale);
    expect(words(p, finale, 'FreeFinishingPolicy', 'error')).toMatch(/policy of Honor itself/);
  });

  it('a bonus another branch already gives is an error; this mod\'s branch-less policy as a bonus is fine and not told to choose a branch', () => {
    const shared = branch('POLICY_BRANCH_TRADITION', { columns: { FreeFinishingPolicy: 'POLICY_HONOR_FINISHER' } });
    expect(words(projectOf(shared), shared, 'FreeFinishingPolicy', 'error')).toMatch(/already the finishing bonus of Honor/);
    const opener = branch('POLICY_BRANCH_TRADITION', { columns: { FreePolicy: 'POLICY_LIBERTY' } });
    expect(words(projectOf(opener), opener, 'FreePolicy', 'error')).toMatch(/already the opening bonus of Liberty/);
    const mine = { ...newPolicy('Grand Finale'), row: { new: 'POLICY_TRADITION_FINISHER' } } as ModComponent;
    const p = projectOf(mine);
    const finale = branch('POLICY_BRANCH_TRADITION', { columns: { FreeFinishingPolicy: componentTypeName('policy', mine, normalizeTypePrefix(p.properties.typePrefix)) } });
    p.components.push(finale);
    expect(issuesOf(p, finale).filter((i) => i.severity === 'error')).toEqual([]);
    expect(on(p, mine, 'PolicyBranchType')).toEqual([]);
    // Without that change, the same policy is told to choose a branch or become a bonus.
    expect(words(projectOf(mine), mine, 'PolicyBranchType')).toMatch(/opening or finishing bonus/);
  });

  it('no opening bonus on an ordinary branch is an error with the reason; no finishing bonus is allowed', () => {
    const none = branch('POLICY_BRANCH_HONOR', { columns: { FreePolicy: null } });
    const text = words(projectOf(none), none, 'FreePolicy', 'error');
    expect(text).toMatch(/needs an opening bonus/);
    expect(text).toMatch(/computer players choose badly/);
    expect(on(projectOf(none), none, 'FreePolicy', 'error')).toHaveLength(1);
    const noFinish = branch('POLICY_BRANCH_HONOR', { columns: { FreeFinishingPolicy: null } });
    expect(on(projectOf(noFinish), noFinish, 'FreeFinishingPolicy', 'error')).toEqual([]);
    const db = runOnRealDb(projectOf(noFinish), /^PolicyBranchTypes$/);
    expect(rows(db, "SELECT FreeFinishingPolicy FROM PolicyBranchTypes WHERE Type = 'POLICY_BRANCH_HONOR'")).toEqual([{ FreeFinishingPolicy: null }]);
    db.close();
  });

  it('free policies: too many warns; on a branch with no era they are never given', () => {
    const many = branch('POLICY_BRANCH_FREEDOM', { columns: { FirstAdopterFreePolicies: 6 } });
    expect(words(projectOf(many), many, 'FirstAdopterFreePolicies', 'warning')).toMatch(/give at most 2/);
    expect(on(projectOf(branch('POLICY_BRANCH_FREEDOM', { columns: { FirstAdopterFreePolicies: 3 } })), many, 'FirstAdopterFreePolicies')).toEqual([]);
    const noEra = branch('POLICY_BRANCH_TRADITION', { columns: { FirstAdopterFreePolicies: 1 } });
    expect(words(projectOf(noEra), noEra, 'FirstAdopterFreePolicies', 'warning')).toMatch(/never gives its free policies/);
    noEra.columns.EraPrereq = 'ERA_ANCIENT';
    expect(on(projectOf(noEra), noEra, 'FirstAdopterFreePolicies')).toEqual([]);
    // Patronage has an era of its own.
    const patronage = branch('POLICY_BRANCH_PATRONAGE', { columns: { FirstAdopterFreePolicies: 1 } });
    expect(on(projectOf(patronage), patronage, 'FirstAdopterFreePolicies')).toEqual([]);
  });

  it('an ideology\'s era warns that it does not change when it is chosen; a starting branch raised warns, more so for all four', () => {
    const freedom = branch('POLICY_BRANCH_FREEDOM', { columns: { EraPrereq: 'ERA_MODERN' } });
    expect(words(projectOf(freedom), freedom, 'EraPrereq', 'warning')).toMatch(/does not change when it can be chosen/);
    // The game chooses ideologies after the Industrial era (CvPlayerPolicies::IsTimeToChooseIdeology), i.e. in the Modern era.
    expect(words(projectOf(freedom), freedom, 'EraPrereq', 'warning')).toMatch(/on reaching the Modern era, or on building 3 Factories/);
    expect(columnSpec('PolicyBranchTypes', 'EraPrereq')!.spec.hint).toMatch(/on reaching the Modern era, or on building 3 Factories/);
    expect(columnSpec('PolicyBranchTypes', 'EraPrereq')!.spec.hint).not.toMatch(/the Industrial era/);
    const four = ['POLICY_BRANCH_TRADITION', 'POLICY_BRANCH_LIBERTY', 'POLICY_BRANCH_HONOR', 'POLICY_BRANCH_PIETY'].map((t) => branch(t, { columns: { EraPrereq: 'ERA_CLASSICAL' } }));
    expect(words(projectOf(four[0]!), four[0]!, 'EraPrereq', 'warning')).toMatch(/can no longer open Tradition at the start/);
    expect(words(projectOf(...four), four[0]!, 'EraPrereq', 'warning')).toMatch(/no branch can be opened, and no policy adopted, at the start/);
    // Every ordinary branch counts, not four names: Patronage opened from the Ancient era keeps something to open.
    const early = branch('POLICY_BRANCH_PATRONAGE', { columns: { EraPrereq: 'ERA_ANCIENT' } });
    expect(words(projectOf(...four, early), four[0]!, 'EraPrereq', 'warning')).not.toMatch(/no branch can be opened/);
    expect(words(projectOf(...four, early), four[0]!, 'EraPrereq', 'warning')).toMatch(/can no longer open Tradition/);
    // Rationalism raised further was never open at the start: nothing to say.
    const later = branch('POLICY_BRANCH_RATIONALISM', { columns: { EraPrereq: 'ERA_INDUSTRIAL' } });
    expect(on(projectOf(later), later, 'EraPrereq')).toEqual([]);
    const patronage = branch('POLICY_BRANCH_PATRONAGE', { columns: { EraPrereq: 'ERA_ANCIENT' } });
    expect(on(projectOf(patronage), patronage, 'EraPrereq')).toEqual([]);
  });

  it('settings an ideology never reads warn', () => {
    const order = branch('POLICY_BRANCH_ORDER', { columns: { LockedWithoutReligion: 1, AIDelayNoReligion: 1, FreePolicy: 'POLICY_TRADITION_FINISHER' } });
    const p = projectOf(order);
    expect(words(p, order, 'LockedWithoutReligion', 'warning')).toMatch(/does nothing on Order/);
    expect(words(p, order, 'AIDelayNoReligion', 'warning')).toMatch(/does nothing on Order/);
    expect(words(p, order, 'FreePolicy', 'warning')).toMatch(/never gives an opening bonus/);
  });

  it('a rename and a new description write the branch\'s text', () => {
    const t = branch('POLICY_BRANCH_HONOR', { texts: { Description: 'Glory', Help: 'Fighting pays.' } });
    const db = runOnRealDb(projectOf(t), /^PolicyBranchTypes$/);
    const row = rows(db, "SELECT Description, Help FROM PolicyBranchTypes WHERE Type = 'POLICY_BRANCH_HONOR'")[0]!;
    expect(String(row.Description)).toMatch(/^TXT_KEY_.*5CAM_NAME$/);
    expect(String(row.Help)).toMatch(/^TXT_KEY_.*5CAM_HELP$/);
    db.close();
  });

  it('a new bonus without a new description warns: the policy screen shows only the description', () => {
    const t = branch('POLICY_BRANCH_HONOR', { columns: { FreeFinishingPolicy: null } });
    expect(words(projectOf(t), t, 'FreeFinishingPolicy', 'warning')).toMatch(/Write a new description so players see the new bonus/);
    t.texts = withChangeHelp(t, 'Honour: no finishing bonus.');
    expect(on(projectOf(t), t, 'FreeFinishingPolicy')).toEqual([]);
  });
});

describe('what the policy screen shows', () => {
  it('a rename and a new description of an ordinary branch also rewrite the keys the screen reads, the title in capitals', () => {
    const t = branch('POLICY_BRANCH_HONOR', { texts: { Description: 'Glory', Help: 'Fighting pays.' } });
    const xml = generateMod(projectOf(t)).files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(xml).toContain('<Delete Tag="TXT_KEY_POLICY_BRANCH_HONOR_CAP"/>');
    expect(xml).toContain('<Delete Tag="TXT_KEY_POLICY_BRANCH_HONOR_HELP"/>');
    expect(xml).toMatch(/<Row Tag="TXT_KEY_POLICY_BRANCH_HONOR_CAP">\s*<Text>GLORY<\/Text>/);
    expect(xml).toMatch(/<Row Tag="TXT_KEY_POLICY_BRANCH_HONOR_HELP">\s*<Text>Fighting pays.<\/Text>/);
    // Deletes come before the rows that replace them.
    expect(xml.indexOf('<Delete Tag="TXT_KEY_POLICY_BRANCH_HONOR_CAP"/>')).toBeLessThan(xml.indexOf('<Row Tag="TXT_KEY_POLICY_BRANCH_HONOR_CAP">'));
  });

  it('an ideology\'s screens read its columns: no game key is rewritten', () => {
    const t = branch('POLICY_BRANCH_ORDER', { texts: { Description: 'Plan', Help: 'Planned.' } });
    const xml = generateMod(projectOf(t)).files.find((f) => f.path === 'XML/GameText.xml')!.content;
    expect(xml).not.toContain('<Delete');
    expect(xml).not.toContain('TXT_KEY_POLICY_BRANCH_ORDER_CAP');
  });

  it('two changes renaming the same branch differently clash', () => {
    const a = branch('POLICY_BRANCH_HONOR', { texts: { Description: 'Glory' } });
    const b = { ...branch('POLICY_BRANCH_HONOR', { texts: { Description: 'Valour' } }), name: 'Second' };
    expect(generateMod(projectOf(a, b)).textConflicts!.map((c) => c.tag)).toContain('TXT_KEY_POLICY_BRANCH_HONOR_CAP');
  });
});

describe('two-way lists, the general rules', () => {
  it('the XML path writes each added row and its mirror', () => {
    const t = branch('POLICY_BRANCH_HONOR', { lists: closes('POLICY_BRANCH_PIETY') });
    const { tables } = childRowTables(t, { PolicyBranchType: 'POLICY_BRANCH_HONOR' });
    expect(tables).toEqual([
      {
        name: 'PolicyBranch_Disables',
        rows: [
          { PolicyBranchType: 'POLICY_BRANCH_HONOR', PolicyBranchDisable: 'POLICY_BRANCH_PIETY' },
          { PolicyBranchType: 'POLICY_BRANCH_PIETY', PolicyBranchDisable: 'POLICY_BRANCH_HONOR' },
        ],
      },
    ]);
  });

  it('the preview says a removal is both ways too', () => {
    const t = branch('POLICY_BRANCH_HONOR', { lists: { PolicyBranch_Disables: { removed: [{ PolicyBranchDisable: 'POLICY_BRANCH_PIETY' }] } } });
    const details = generateMod(projectOf(t)).explain.find((e) => e.title === `Change to the game: ${t.name}`)!.details.join(' ');
    expect(details).toMatch(/Opening it closes these branches, removed: Piety\. Written both ways/);
  });

  it('a branch shows the rows another change writes for it, and removing one of them warns', () => {
    const tradition = branch('POLICY_BRANCH_TRADITION', { columns: { AIMutuallyExclusive: 1 }, lists: closes('POLICY_BRANCH_LIBERTY') });
    const liberty = branch('POLICY_BRANCH_LIBERTY', { columns: { AIMutuallyExclusive: 1 } });
    const details = generateMod(projectOf(tradition, liberty)).explain.find((e) => e.title === `Change to the game: ${liberty.name}`)!.details.join(' ');
    expect(details).toMatch(/Opening it closes these branches, also set by “[^”]+”: Tradition/);
    liberty.lists = { PolicyBranch_Disables: { removed: [{ PolicyBranchDisable: 'POLICY_BRANCH_TRADITION' }] } };
    expect(words(projectOf(tradition, liberty), liberty, 'PolicyBranch_Disables', 'warning')).toMatch(/does not work for sure/);
  });

  it('a policy of this mod picked as a bonus is not told to choose a branch, through the picker\'s own flag', () => {
    expect(columnSpec('PolicyBranchTypes', 'FreeFinishingPolicy')!.spec).toHaveProperty('choices.projectPolicies', true);
  });
});

