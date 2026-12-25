/**
 * A new flavor (docs/reference/game-code/other-settings.md, "Flavors"): one row of Flavors holding only its
 * name, written with INSERT OR IGNORE so several mods may declare the same goal: the first to load adds it, the others find it there. The game counts the
 * flavors after every mod has loaded (CvDllDatabaseUtility.cpp 375-390), and a leader's values are read for every
 * flavor there is (CvInfos.cpp 5569), so the leaders and items of this mod (or another) that name it weigh it.
 */

import type { FlavorComponent } from '../types';
import { componentTypeName, toFileFragment } from '../ids';
import { renderSqlScript } from '../emit/sql';
import { sqlQuote } from '../emit/ops';
import { FIVE_CAM_STAMP, pushExplain, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { flavorUsers } from '../schema/flavors';

export function generateFlavor(ctx: Ctx, flavor: FlavorComponent): GeneratedTextFile[] {
  const type = componentTypeName('flavor', flavor, ctx.prefix);
  const file = toFileFragment(flavor);
  const users = flavorUsers(ctx.project, type);
  pushExplain(ctx, {
    title: `New goal for computer players: ${flavor.name}`,
    details: [
      'A goal of this mod’s own: computer players weigh it only through the leaders and items given a value of it.',
      users.length > 0 ? `Given a value by: ${users.join(', ')}.` : 'Nothing in this mod gives it a value yet.',
    ],
    technical: [
      `Name in the game: ${type}.`,
      `File: SQL/Flavor_${file}.sql (added only if no other mod has added the same name).`,
      writesToWords(['Flavors']),
    ],
  });
  return [
    {
      path: `SQL/Flavor_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\nNew flavor "${flavor.name}" (${type}): kept if another mod already added it.`,
        statements: [`INSERT OR IGNORE INTO Flavors (Type) VALUES (${sqlQuote(type)});`],
      }),
    },
  ];
}
