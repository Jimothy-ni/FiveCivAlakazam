/**
 * The technology tree as this mod leaves it: the game's technologies after this mod's changes, and this mod's own. The
 * place rule of validation and the technology editor read it, so both say the same about who holds a square.
 */

import { gameRowView, itemView, oncePerPass, type ItemView } from './itemView';
import { techSquare } from './ownColumns';
import { TECHNOLOGIES } from './schema/civ5data';
import { techPrereqs } from './schema/childTables/technologies';
import { squareKey } from './schema/tableFields/technologies';
import { isNew, isTweak, type ModComponent } from './types';
import { quotedName } from './format';

/** A technology as this mod leaves it, with the component of this mod that places it (none: the game's). */
export interface PlacedTech {
  type: string;
  name: string;
  /** One of this mod's own, not one of the game's. */
  own: boolean;
  x: number;
  y: number;
  needs: string[];
  by: ModComponent | undefined;
}
/** The whole tree, the game's technologies and this mod's own, read once per pass (the place rule, and the editor's note on a square). */
const techTree = oncePerPass((view): { game: readonly PlacedTech[]; mine: readonly PlacedTech[] } => {
  const components = view.project?.components ?? [];
  const own = components.filter((c) => isNew(c, 'technology'));
  const leadsTo = new Map<string, string[]>();
  for (const c of own) {
    const type = itemView(c, view.context).ownType;
    if (!type) continue;
    for (const n of c.ext.leadsTo ?? []) if (!techPrereqs(c).includes(n)) leadsTo.set(n, [...(leadsTo.get(n) ?? []), type]);
  }
  const game = TECHNOLOGIES.map((t) => {
    const v = gameRowView('technology', t.type, view.context);
    const by = components.find((c) => isTweak(c) && c.area === 'technology' && c.row.existing === t.type && ('GridX' in c.columns || 'GridY' in c.columns));
    const needs = [...v.rows('Technology_PrereqTechs').map((r) => String(r.PrereqTech ?? '')), ...(leadsTo.get(t.type) ?? [])];
    return { type: t.type, name: t.label, own: false, x: Number(v.get('GridX')), y: Number(v.get('GridY')), needs, by };
  });
  const mine: PlacedTech[] = [];
  for (const c of own) {
    const type = itemView(c, view.context).ownType;
    const sq = techSquare(c);
    if (type) mine.push({ type, name: quotedName(c.name), own: true, x: sq.gridX, y: sq.gridY, needs: techPrereqs(c), by: c });
  }
  return { game, mine };
});

/** Every technology but the view's own, where this mod leaves it. */
export function otherTechs(view: ItemView): PlacedTech[] {
  const tree = techTree(view);
  return [...tree.game, ...tree.mine].filter((t) => t.type !== view.ownType && !(t.own && t.by === view.component));
}

/** The last column of what the view's technology requires, as this mod leaves them; -1 when it requires nothing. */
export const lastNeededColumn = (view: ItemView): number => {
  const needs = new Set(view.rows('Technology_PrereqTechs').map((r) => r.PrereqTech));
  return Math.max(-1, ...otherTechs(view).filter((t) => needs.has(t.type)).map((t) => t.x));
};

/** The squares ("x,y") every technology but the view's own holds, for finding a free one. */
export const takenTechSquares = (view: ItemView): ReadonlySet<string> => new Set(otherTechs(view).map((t) => squareKey(t.x, t.y)));
