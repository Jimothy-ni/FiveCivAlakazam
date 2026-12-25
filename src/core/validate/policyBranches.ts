/**
 * The traps of a change to a game policy branch or ideology, from the game's code (docs/reference/game-code/policy-branches.md,
 * B8-B19 and Part 4). The list's own traps (a branch closing an ideology or
 * itself, computer players ignoring it) are on its spec
 * (schema/childTables/policyBranches.ts). Each check reads what the branches
 * end with across this mod: the game's rows, then this mod's changes.
 */

import { possessive } from '../format';
import type { ModProject, TweakComponent } from '../types';
import { ERAS } from '../schema/civ5data';
import { componentTypeName } from '../ids';
import { branchLabel, policyLabel } from '../schema/policyTree';
import { policyPlace } from '../policySquares';
import { viewOfType, type ItemViewContext } from '../itemView';
import { branchEnds, GAME_BRANCHES, isIdeology } from '../schema/policyBranchRules';
import { tweakColumnLabel } from '../schema/tweakLabels';
import { tweakTargetInfo } from '../schema/tweaks';
import { changeText } from '../schema/areas';
import { eraRank } from '../schema/worldCongress';
import { isNew, isTweak } from '../types';
import { written as set } from '../cells';
import { isYes } from '../yes';

/** More free policies than this is a warning: twice the most the game's own branches give (the ideologies' first adopter: 2). */
const MOST_FREE = 4;

const BRANCHES = GAME_BRANCHES;

/** The branches whose opening or finishing bonus a policy ends as, across this mod. */
function bonusOf(project: ModProject | undefined, type: string): { branch: string; column: 'FreePolicy' | 'FreeFinishingPolicy' }[] {
  const out: { branch: string; column: 'FreePolicy' | 'FreeFinishingPolicy' }[] = [];
  for (const branch of BRANCHES) {
    for (const column of ['FreePolicy', 'FreeFinishingPolicy'] as const) if (branchEnds(project, branch, column) === type) out.push({ branch, column });
  }
  return out;
}

const BONUS_WORDS = { FreePolicy: 'opening bonus', FreeFinishingPolicy: 'finishing bonus' } as const;

/** Every problem of a change to a game branch, as severity, message and box. */
export function policyBranchChecks(
  c: TweakComponent,
  ctx: ItemViewContext
): { severity: 'error' | 'warning'; message: string; field: string }[] {
  const out: { severity: 'error' | 'warning'; message: string; field: string }[] = [];
  const { project, prefix } = ctx;
  const branch = c.row.existing;
  if (!branch) return out;
  const info = tweakTargetInfo('policyBranch');
  const box = (column: string) => `“${tweakColumnLabel(info, column)}”`;
  const name = branchLabel(branch);
  const ideology = isIdeology(branch);
  const ends = (column: string) => branchEnds(project, branch, column, c);
  /** An era's place in the game's order, this mod's after the game's (Ancient 0); -1 for none or one neither has. */
  const eraIndex = (era: unknown) => (typeof era === 'string' ? (eraRank(era, project, prefix) ?? -1) : -1);
  const eraName = (era: unknown) =>
    ERAS.find((e) => e.type === era)?.label ?? ((project?.components ?? []).find((x) => isNew(x, 'era') && componentTypeName('era', x, prefix) === era)?.name.trim() || String(era));
  const policyName = (type: string) => {
    const own = (project?.components ?? []).find((x) => isNew(x, 'policy') && componentTypeName('policy', x, prefix) === type);
    return own ? own.name.trim() || type : policyLabel(type);
  };

  // The opening and finishing bonus: a policy with no branch of its own, of this branch only (B9, B10).
  for (const column of ['FreePolicy', 'FreeFinishingPolicy'] as const) {
    const value = c.columns[column];
    if (typeof value !== 'string' || !value) continue;
    if (column === 'FreePolicy' && ideology) {
      out.push({ severity: 'warning', field: column, message: `${name} is an ideology: it is chosen on the ideology screen, never opened the ordinary way, so it never gives an opening bonus. Remove it.` });
      continue;
    }
    const policy = viewOfType('Policies', value, ctx);
    const own = policy && policyPlace(policy).branch;
    if (own) {
      out.push({
        severity: 'error',
        field: column,
        message:
          own === branch
            ? column === 'FreePolicy'
              ? `${box(column)}: ${policyName(value)} is a policy of ${name} itself, so it would become one more policy to adopt before ${name} is finished. Choose a policy with no branch of its own.`
              : `${box(column)}: ${policyName(value)} is a policy of ${name} itself: it would be given only once ${name} is finished, which needs it first, so it is never given (and one bought by hand makes later policies cheaper). Choose a policy with no branch of its own.`
            : `${box(column)}: ${policyName(value)} is a policy of ${branchLabel(own)}: as a bonus of ${name} it would be had without ${branchLabel(own)} being open, count towards finishing ${branchLabel(own)}, and be switched off and on with it. Choose a policy with no branch of its own.`,
      });
      continue;
    }
    const others = bonusOf(project, value).filter((b) => !(b.branch === branch && b.column === column));
    if (others.length > 0) {
      const o = others[0]!;
      out.push({
        severity: 'error',
        field: column,
        message: `${box(column)}: ${policyName(value)} is already the ${BONUS_WORDS[o.column]} of ${o.branch === branch ? 'this branch' : branchLabel(o.branch)}. A player has it once: the second time it gives nothing, and closing a branch would switch it off for the other. Choose a policy no branch uses.`,
      });
    }
  }

  // The policy screen never draws a bonus policy: only the branch's description says what it gives (SocialPolicyPopup).
  const bonusChanged = (['FreePolicy', 'FreeFinishingPolicy'] as const).filter((column) => column in c.columns && c.columns[column] !== '' && !(column === 'FreePolicy' && ideology));
  if (bonusChanged.length > 0 && !changeText(c, 'help').trim()) {
    out.push({
      severity: 'warning',
      field: bonusChanged[0]!,
      message: `the policy screen never shows the bonus policy itself, only ${possessive(name)} description, which still describes the game’s bonus. Write a new description so players see the new bonus.`,
    });
  }

  // Free policies for the first and second to open it (B11, B12).
  for (const column of ['FirstAdopterFreePolicies', 'SecondAdopterFreePolicies']) {
    const value = c.columns[column];
    if (!set(value) || value === null) continue;
    const n = Number(value);
    if (n > MOST_FREE) {
      out.push({
        severity: 'warning',
        field: column,
        message: `${box(column)} is ${n}: the game’s own branches give at most 2, and the game sets no limit, so a large number upsets the whole game. Keep it small.`,
      });
    }
    if (n > 0 && eraIndex(ends('EraPrereq')) < 0) {
      out.push({
        severity: 'warning',
        field: column,
        message: `${name} needs no era, so the game never gives its free policies (they are given only when the era needed is no earlier than the era the game started in). Choose Ancient under ${box('EraPrereq')} to keep it open from the start and give them.`,
      });
    }
  }

  // The era needed (B8).
  const era = c.columns.EraPrereq;
  if (typeof era === 'string' && era) {
    if (ideology) {
      out.push({
        severity: 'warning',
        field: 'EraPrereq',
        message: `${name} is an ideology: ${box('EraPrereq')} does not change when it can be chosen (on reaching the Modern era, or on building 3 Factories); it only decides whether its free tenets are given, in a game started in that era or earlier.`,
      });
    } else if (eraIndex(era) > 0) {
      // Every ordinary branch that can still be opened at the start: no era, or the Ancient era (B8).
      const openAtStart = (b: string) => eraIndex(branchEnds(project, b, 'EraPrereq', c)) <= 0;
      const stillOpen = BRANCHES.filter((b) => !isIdeology(b) && openAtStart(b));
      const wasOpen = eraIndex(branchEnds(undefined, branch, 'EraPrereq')) <= 0;
      if (stillOpen.length === 0) {
        out.push({
          severity: 'warning',
          field: 'EraPrereq',
          message: `with this mod every policy branch needs an era after the Ancient, so no branch can be opened, and no policy adopted, at the start of a game. ${name} now opens from the ${eraName(era)} era.`,
        });
      } else if (wasOpen) {
        out.push({ severity: 'warning', field: 'EraPrereq', message: `players can no longer open ${name} at the start of a game, only from the ${eraName(era)} era.` });
      }
    }
  }

  // Settings an ideology never reads (B14-B19: ideologies are chosen, not opened the ordinary way).
  if (ideology) {
    for (const column of ['LockedWithoutReligion', 'AIMutuallyExclusive', 'AIDelayNoReligion', 'AIDelayNoCulture', 'AIDelayNoCityStates', 'AIDelayNoScience']) {
      if (set(c.columns[column])) {
        out.push({ severity: 'warning', field: column, message: `${box(column)} does nothing on ${name}: an ideology is chosen on the ideology screen, never opened the way this setting is read. Remove it.` });
      }
    }
  }

  // Computer players keep apart through one group for the whole game (B15): every branch in it should close every other.
  if (!ideology && isYes(ends('AIMutuallyExclusive'))) {
    const linked = closedPairs(project);
    const mine = linked.get(branch) ?? new Set();
    if (mine.size > 0) {
      const group = BRANCHES.filter((b) => b !== branch && !isIdeology(b) && isYes(branchEnds(project, b, 'AIMutuallyExclusive')));
      const open = group.filter((b) => !mine.has(b));
      if (open.length > 0) {
        out.push({
          severity: 'warning',
          field: 'AIMutuallyExclusive',
          message: `computer players open only one branch of the whole group (${[branch, ...group].map(branchLabel).join(', ')}), but ${name} does not close ${open.map(branchLabel).join(' or ')}, so players may have both open. Computer players can keep apart only one group: make every branch in it close every other, or turn this off for the rest.`,
        });
      }
    }
  }
  return out;
}

/** Which branches close which, as this mod writes them (both ways: the list is two-way); the game's own close none. */
function closedPairs(project: ModProject | undefined): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const link = (a: string, b: string) => (out.get(a) ?? out.set(a, new Set()).get(a)!).add(b);
  for (const c of project?.components ?? []) {
    if (!isTweak(c) || c.area !== 'policyBranch' || !c.row.existing) continue;
    for (const row of c.lists?.PolicyBranch_Disables?.added ?? []) {
      const other = String(row.PolicyBranchDisable ?? '');
      if (!other || other === c.row.existing) continue;
      link(c.row.existing, other);
      link(other, c.row.existing);
    }
  }
  return out;
}
