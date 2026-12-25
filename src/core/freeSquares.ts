/**
 * New policies and technologies start where nothing is: each kind's own start (factory.ts) knows only the unchanged
 * game, so as one is added its square is checked against the game as this mod leaves it, the mod's own included.
 */

import { itemView, viewContext, type ItemView } from './itemView';
import { normalizeTypePrefix } from './ids';
import { techEra, techSquare } from './ownColumns';
import { allPolicies, policyOnSameSquare, policyPlace } from './policySquares';
import { lastNeededColumn, otherTechs, takenTechSquares } from './techSquares';
import { freePolicySquare, isIdeology } from './schema/policyTree';
import { techPrereqs } from './schema/childTables/technologies';
import { freeTechSpot, squareKey } from './schema/tableFields/technologies';
import { isNew, type ModComponent, type ModProject } from './types';

/** The items as they are added to the project: a policy or technology whose square is taken moves to a free one. */
export function onFreeSquares(project: ModProject, added: readonly ModComponent[]): ModComponent[] {
  const placed: ModComponent[] = [];
  for (const c of added) {
    if (!isNew(c, 'policy') && !isNew(c, 'technology')) {
      placed.push(c);
      continue;
    }
    const view = itemView(c, viewContext({ ...project, components: [...project.components, ...placed, c] }, normalizeTypePrefix(project.properties.typePrefix)));
    placed.push({ ...c, ...(isNew(c, 'policy') ? policyMove(c, view) : techMove(c, view)) } as ModComponent);
  }
  return placed;
}

function policyMove(c: ModComponent, view: ItemView): Partial<ModComponent> {
  const { branch } = policyPlace(view);
  if (!branch || isIdeology(branch) || !policyOnSameSquare(view)) return {};
  const taken = new Set(allPolicies(view).filter((p) => p.branch === branch && p.component?.id !== c.id).map((p) => `${p.gridX},${p.gridY}`));
  const square = freePolicySquare(branch, taken);
  return square ? { columns: { ...c.columns, GridX: square.gridX, GridY: square.gridY } } : {};
}

function techMove(c: ModComponent, view: ItemView): Partial<ModComponent> {
  if (!isNew(c, 'technology')) return {};
  const at = techSquare(c);
  if (!otherTechs(view).some((t) => t.x === at.gridX && t.y === at.gridY)) return {};
  const era = techEra(c);
  const taken = takenTechSquares(view);
  // Its start requires the technology left of its first square; one that still does requires the one left of the new,
  // and nothing in the tree's first column. One that requires what the user chose goes to the right of that.
  const needs = techPrereqs(c);
  const asStarted = needs.length === 1 && needs[0] === freeTechSpot(era).prereq;
  const spot = freeTechSpot(era, taken, asStarted ? -1 : lastNeededColumn(view));
  if (taken.has(squareKey(spot.gridX, spot.gridY))) return {};
  const columns = { ...c.columns, GridX: spot.gridX, GridY: spot.gridY };
  if (!asStarted) return { columns };
  const lists = { ...c.lists };
  delete lists.Technology_PrereqTechs;
  if (spot.prereq) lists.Technology_PrereqTechs = { added: [{ PrereqTech: spot.prereq }] };
  return { columns, lists };
}
