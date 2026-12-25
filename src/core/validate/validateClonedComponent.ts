/** Cloned-row component validation (promotion / policy / belief / game speed / difficulty / project). */

import { CITY_LOOK_COLUMNS, CITY_STATE_LOOK_OPTIONS } from '../schema/civ5data';
import { withArticle, quotedName } from '../format';
import { fieldLabel } from '../schema/fieldLabels';
import type { BasedRowComponent, NewComponent } from '../types';
import { componentChecks, viewsOf, type V } from './shared';
import { componentTypeName } from '../ids';
import { notABasis, tweakRowName, tweakTargetInfo } from '../schema/tweaks';
import { blanksWarning } from '../schema/worldCongress';
import { CONGRESS_PICTURES } from '../schema/victoryCongressWords';
import { DB_POLICIES, DB_TABLE_COLUMNS } from '../schema/civ5db.generated';
import { policyPlace } from '../policySquares';
import { pickedElsewhere } from './pickedElsewhere';
import { gameBaseOf, projectChecks } from '../schema/projects';
import { addedRowPlace } from './childRows';
import { cityStateChecks } from '../schema/cityStates';
import { itemView } from '../itemView';
import { basedOn, isNew, kindOf } from '../types';

const POLICY_BY_TYPE = new Map(DB_POLICIES.map((p) => [p.type, p]));

export function validateClonedComponent(v: V, c: BasedRowComponent): void {
  const { projectItemByType } = v;
  const { err, warn, checkAsset, checkPicture, checkColumns } = componentChecks(v, c);
  const info = tweakTargetInfo(c.area);

  const projectSource = projectItemByType.get(c.row.new);
  if (!c.row.new) {
    err(`pick the ${info.noun} it is based on.`, 'row');
  } else if (notABasis(kindOf(c), c.row.new)) {
    // A game row a change may edit but a new one may not start from (a World Congress project's city focus); its picker never offers it.
    err(info.notBasisWhy?.(c.row.new) ?? `a new ${info.noun} cannot be based on ${tweakRowName(c.area, c.row.new)}. Choose another under “Based on”.`, 'row');
  } else if (info.types.has(c.row.new)) {
    // One of the game's: what it needs of the player's game is said for every kind (./neededPackages.ts).
  } else if (projectSource && kindOf(projectSource) === kindOf(c)) {
    // Cloning another of this mod's rows: walk the clone chain and reject loops
    // (a cycle, including cloning itself, would leave the row cloning nothing).
    const ownType = componentTypeName(c.area, c, v.prefix);
    const seen = new Set<string>([ownType]);
    let cursor: NewComponent | undefined = projectSource;
    while (cursor) {
      const cursorType = componentTypeName(cursor.area, cursor, v.prefix);
      if (seen.has(cursorType)) {
        err(`it is based on ${quotedName(projectSource.name)}, which leads back to this ${info.noun}. Base it on ${withArticle(info.noun)} from the game instead, or break the loop.`, 'row');
        break;
      }
      seen.add(cursorType);
      const next = basedOn(cursor);
      cursor = next ? projectItemByType.get(next) : undefined;
    }
  } else {
    err(`the ${info.noun} it is based on is not in the game or this mod (Modders: ${c.row.new}). Choose another under “Based on”.`, 'row');
  }

  // Identity, text and icon columns are refused; numbers and Type references are checked.
  checkColumns(c.columns, info.table, false);

  // A belief's one kind and a game speed's whole calendar are rules of the game row, in ./itemRules.
  if (isNew(c, 'policy')) validatePolicy(v, c);
  if (isNew(c, 'project')) validateProject(v, c);
  // A congress name's blanks: its words are its name, so the check stays with the kind.
  if (isNew(c, 'leagueName')) {
    const w = blanksWarning(c.name);
    if (w) warn(w, 'name');
  }
  if (isNew(c, 'cityState')) {
    // Its city look is its three ArtStyle columns, set together by one pick: a mix the game's art does not
    // know is refused, as a new civilization's (validateCivilization.ts); a change's mix is refused by its pick's check.
    if (CITY_LOOK_COLUMNS.some((col) => col in c.columns) && !CITY_STATE_LOOK_OPTIONS.some((o) => CITY_LOOK_COLUMNS.every((col) => String(c.columns[col] ?? '') === o.values[col]))) {
      err(`its city look (${CITY_LOOK_COLUMNS.map((col) => String(c.columns[col] ?? 'not set')).join(', ')}) is not one of the sets the game’s civilizations and city-states use, so it is not known to draw. Choose one under “City look”.`, 'cityLook');
    }
    // A city-state's traps (src/core/schema/cityStates.ts).
    for (const check of cityStateChecks(v.project, v.prefix, { component: c })) (check.severity === 'error' ? err : warn)(check.message, check.field);
  }
  // A promotion's level-up rules (what it needs first, which units take it, what gives it) are rules of the game row, in ./itemRules.

  // A table with no icon column (Beliefs, MinorCivilizations) never has its icon written, and its editor offers none.
  if ((DB_TABLE_COLUMNS[info.table] ?? []).includes('IconAtlas')) checkAsset(c.assets.icon, `${info.noun} icon`, 'assets.icon');
  // A World Congress special session's or project's picture.
  if (isNew(c, 'leagueSession') || isNew(c, 'leagueProject')) {
    const place = CONGRESS_PICTURES[c.area].place;
    checkPicture(c.assets, place, fieldLabel(kindOf(c), `assets.${place}`)?.label ?? `${info.noun} picture`, `assets.${place}`);
  }
}

/**
 * A project's traps (src/core/schema/projects.ts): the
 * values it ends with, through this mod's own projects to the game's it starts from.
 */
function validateProject(v: V, c: BasedRowComponent): void {
  const { err, warn } = componentChecks(v, c);
  if (!isNew(c, 'project')) return;
  const base = gameBaseOf(v.project, c.row.new, v.prefix);
  // The values it ends with, through this mod's own projects to the game's it starts from.
  const view = itemView(c, viewsOf(v));
  const value = (column: string) => view.get(column);
  const changed = (column: string) => column in c.columns && c.columns[column] !== '';
  for (const check of projectChecks(value, changed, { ownType: componentTypeName(c.area, c, v.prefix), base, project: v.project, prefix: v.prefix })) {
    (check.severity === 'error' ? err : warn)(check.message, check.field, check.needs ? addedRowPlace(c, check.field, 'PrereqProjectType', check.needs) : undefined);
  }
}

/**
 * A copy of a branch opener or finisher. Its place, requirements and loops are
 * rules of the game row, in ./itemRules; this one is a new policy's: the game's
 * opener keeps its own way of being adopted.
 */
function validatePolicy(v: V, c: BasedRowComponent): void {
  const { warn } = componentChecks(v, c);
  const source = POLICY_BY_TYPE.get(c.row.new);
  const place = policyPlace(itemView(c, viewsOf(v)));
  // A policy with no branch is right where another item picks it among this mod's policies (a branch's bonus).
  if (source && !place.branch && !pickedElsewhere(v.project, componentTypeName(c.area, c, v.prefix), 'policy', viewsOf(v))) {
    // Branch openers and finishers are adopted by opening or completing a
    // branch, not picked; a policy based on one needs a branch of its own.
    warn(
      `${source.label} opens or finishes a policy branch, so a policy based on it has no branch and no player can adopt it. Choose its Branch on Basics, or make it a branch’s opening or finishing bonus (a change to the game’s policy branch).`,
      'PolicyBranchType'
    );
  }
}
