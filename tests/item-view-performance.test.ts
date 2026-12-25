/**
 * Validation runs on every keystroke, so the item views and the rules over
 * them must stay linear in the project: one view per item and
 * game row per pass (src/core/itemView.ts memoises them on the pass's
 * context), and the per-pass tables of itemRules.ts (policy places, names)
 * built once. Measured by counting views built, and by how validation time
 * grows when the project doubles (a ratio, not milliseconds, so a slow machine
 * does not fail it). Without its memo the view is cubic
 * here: 243 ms against 12.5 ms on a 260-item project.
 */
import { describe, expect, it } from 'vitest';
import { newPolicy, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { itemRuleIssues } from '../src/core/validate/itemRules';
import { itemView, viewContext } from '../src/core/itemView';
import { DB_POLICIES, DB_UNITS } from '../src/core/schema/civ5db.generated';
import type { ModProject } from '../src/core/types';

const POLICIES = DB_POLICIES.filter((x) => x.branch);

/** n new policies, n/2 changes to game policies (each editing Requires and moving), 3n/4 promotions, n units. */
function stress(n: number): ModProject {
  const p = newProject('Stress', 'T', { typePrefix: '' });
  for (let i = 0; i < n; i++) p.components.push({ ...newPolicy(`Pol ${i}`), row: { new: POLICIES[i % POLICIES.length]!.type }, columns: { GridX: (i % 5) + 1, GridY: (i % 3) + 1 } });
  for (let i = 0; i < n / 2; i++) {
    const t = newTweak(`Change ${i}`);
    t.area = 'policy';
    t.row = { existing: POLICIES[i % POLICIES.length]!.type };
    t.columns = { GridX: (i % 5) + 1 };
    t.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: POLICIES[(i + 1) % POLICIES.length]!.type }] } };
    p.components.push(t);
  }
  for (let i = 0; i < (3 * n) / 4; i++) p.components.push({ ...newPromotion(`Pro ${i}`), row: { new: 'PROMOTION_SHOCK_1' }, columns: { CannotBeChosen: i % 2 } });
  for (let i = 0; i < n; i++) p.components.push({ ...newUnit(`Unit ${i}`), row: { new: DB_UNITS[i % DB_UNITS.length]!.type } });
  return p;
}

function viewsBuilt(p: ModProject): number {
  const ctx = viewContext(p, '');
  for (const c of p.components) itemRuleIssues(c, ctx);
  return ctx.index!.built;
}

function elapsed(f: () => void): number {
  const start = performance.now();
  f();
  return performance.now() - start;
}

describe('validation stays linear in the project', () => {
  it('each item and game row gets one view per pass', () => {
    const small = stress(40);
    const big = stress(80);
    const builtSmall = viewsBuilt(small);
    const builtBig = viewsBuilt(big);
    // One view per item, plus the game rows they read (bases, other policies on the panel): bounded by the items.
    expect(builtBig).toBeLessThanOrEqual(3 * big.components.length);
    expect(builtBig / builtSmall).toBeLessThan(2.3);
  });

  it('shares starting rows within a pass and picks up edits to the base in the next pass', () => {
    const p = stress(4);
    const promotions = p.components.filter((c) => c.area === 'promotion');
    const list = 'UnitPromotions_UnitCombats';
    const ctx = viewContext(p, '');
    const before = promotions.map((c) => itemView(c, ctx).keptRows(list));
    expect(ctx.index!.sharedStarts.size).toBe(1);
    expect(before[0]!.length).toBeGreaterThan(0);

    const change = newTweak('Remove one combat type');
    change.area = 'promotion';
    change.row = { existing: 'PROMOTION_SHOCK_1' };
    change.lists = { [list]: { removed: [before[0]![0]!] } };
    p.components.push(change);
    const next = viewContext(p, '');
    for (const c of promotions) expect(itemView(c, next).keptRows(list)).toEqual(before[0]!.slice(1));
  });

  it('doubling the project keeps validation time within 3.5 times (worst seen under load: 2.68; the view count above is the real guard)', () => {
    // The generated mod is handed in (as the live analysis does), so the ratio is validation's own.
    const small = stress(40);
    const big = stress(80);
    const genSmall = generateMod(small);
    const genBig = generateMod(big);
    // Interleave both sizes so JIT warm-up and concurrent test workers affect both samples.
    const checkSmall = () => validateProject(small, genSmall);
    const checkBig = () => validateProject(big, genBig);
    checkSmall();
    checkBig();
    const ratios = Array.from({ length: 9 }, (_, i) => {
      const first = elapsed(i % 2 ? checkBig : checkSmall);
      const second = elapsed(i % 2 ? checkSmall : checkBig);
      return i % 2 ? first / second : second / first;
    });
    const ratio = ratios.sort((a, b) => a - b)[4]!;
    expect(ratio).toBeLessThan(3.5);
  });
});
