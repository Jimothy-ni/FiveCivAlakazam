/**
 * Every policy as this mod leaves it: its branch and its square on the branch panel, for the game's policies after this
 * mod's changes and for this mod's own, whatever each is based on. The policy editor and validation read it, so both
 * say the same about who is in a branch and who holds a square.
 */

import { gameRowView, itemView, oncePerPass, type ItemView } from './itemView';
import { baseRow } from './schema/baseRows';
import { DB_POLICIES } from './schema/civ5db.generated';
import { isNew, isTweak, type ModComponent } from './types';
import { numOrBlank as num } from './cells';

interface PolicyPlace {
  /** Its game name. */
  type: string;
  /** Its name in words. */
  name: string;
  /** This mod's own policy, or its (last) change to a game one; none for a game policy it leaves alone. */
  component: ModComponent | undefined;
  /** One of this mod's own policies, not one of the game's. */
  own: boolean;
  branch: string | undefined;
  gridX: number | undefined;
  gridY: number | undefined;
}


/** Where a policy ends up: what it sets itself, over what it is based on (a game policy, or this mod's own). */
export function policyPlace(view: Pick<ItemView, 'get'>): Pick<PolicyPlace, 'branch' | 'gridX' | 'gridY'> {
  const branch = view.get('PolicyBranchType');
  return { branch: typeof branch === 'string' && branch ? branch : undefined, gridX: num(view.get('GridX')), gridY: num(view.get('GridY')) };
}

/** The game's policies, then this mod's own, each where it ends up; worked out once per pass. */
export const allPolicies: (view: ItemView) => readonly PolicyPlace[] = oncePerPass((view): PolicyPlace[] => {
  const components = view.project?.components ?? [];
  const changed = new Map<string, ModComponent>();
  for (const c of components) if (isTweak(c) && c.area === 'policy' && c.row.existing) changed.set(c.row.existing, c);
  const game = DB_POLICIES.map((p) => {
    const component = changed.get(p.type);
    const row = component ? undefined : baseRow('Policies', p.type);
    return { type: p.type, name: p.label, component, own: false, ...policyPlace(component ? gameRowView('policy', p.type, view.context) : { get: (column) => row?.[column] }) };
  });
  const own = components
    .filter((c) => isNew(c, 'policy'))
    .map((c) => {
      const v = itemView(c, view.context);
      return { type: v.ownType ?? '', name: c.name.trim() || 'Unnamed', component: c, own: true, ...policyPlace(v) };
    });
  return [...game, ...own];
});

/** Who else is on a policy's square of its branch panel (a game policy first); undefined when the square is free or it has none. */
export function policyOnSameSquare(view: ItemView): PolicyPlace | undefined {
  const at = policyPlace(view);
  if (!at.branch || at.gridX === undefined || at.gridY === undefined) return undefined;
  return allPolicies(view).find(
    (p) => p.component?.id !== view.component?.id && p.type !== view.ownType && p.branch === at.branch && p.gridX === at.gridX && p.gridY === at.gridY
  );
}
