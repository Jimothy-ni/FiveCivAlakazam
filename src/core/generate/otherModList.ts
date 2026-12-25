/**
 * Rows of another mod's list (types.ts OtherModListComponent): the rows an item of this kind adds to a table
 * another mod makes that hangs on no game item, and the rows of that mod's it removes (DELETE … WHERE, matched by the
 * values each gives), in a file of its own. For a mod this one only loads after, the table is made first as an empty
 * stand-in when missing (CREATE TABLE IF NOT EXISTS), so the rows do nothing and
 * nothing stops (game test G517).
 */

import type { OtherModListComponent } from '../types';
import { toFileFragment } from '../ids';
import { renderSqlScript } from '../emit/sql';
import { learnedMods, otherModName, otherModTableLabel } from '../otherMods';
import { FIVE_CAM_STAMP, plainTypes, pushExplain, type Ctx, type GeneratedTextFile } from './shared';
import { otherModNeedWords, otherModRowStatements, standInTable } from './otherMods';
import { otherModListTable } from '../otherModItems';

export function generateOtherModList(ctx: Ctx, c: OtherModListComponent): GeneratedTextFile[] {
  const found = otherModListTable(ctx.project, c);
  // One still named as its kind says it once.
  const kind = 'Entries of another mod’s list';
  const title = c.name.trim() === kind ? kind : `${kind}: ${c.name}`;
  const edit = c.lists?.[c.ext.table];
  const path = `SQL/OtherModList_${toFileFragment(c)}.sql`;
  if (!found || !edit) {
    pushExplain(ctx, {
      title,
      details: [learnedMods(ctx.project).length ? 'No list chosen yet, or no entries: it writes nothing.' : 'No other mod has been added yet, so it writes nothing. Add one in Mod properties, Advanced, under “If this mod needs another mod”.'],
    });
    return [];
  }
  const { statements, words } = otherModRowStatements(found.table, edit);
  const stand = found.mod.relation === 'dependency' ? [] : [standInTable(found.table)].filter((x): x is string => !!x);
  const name = otherModName(found.mod);
  pushExplain(ctx, {
    title,
    details: [
      plainTypes(ctx, `${otherModTableLabel(found.table.table)} (from ${name}): ${words.length ? words.join('; ') : 'nothing yet'}.`),
      ...otherModNeedWords([found.mod]),
    ],
    technical: [`File: ${path}.`, `Another mod’s list: ${found.table.table} (${(edit.added?.length ?? 0)} added, ${(edit.removed?.length ?? 0)} removed).`],
  });
  if (statements.length === 0) return [];
  return [
    {
      path,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\n"${c.name}": entries of ${found.table.table}, a list ${name} makes.${stand.length ? ` ${name} is listed only under References: the list is made empty first if it is missing.` : ''}`,
        statements: [...stand, ...statements],
      }),
    },
  ];
}
