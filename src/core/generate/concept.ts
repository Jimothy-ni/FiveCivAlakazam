/**
 * Encyclopedia page generator.
 *
 * A new page of the encyclopedia's Game Concepts is wholly new content, so it is written fresh as GameData XML (the
 * Concepts row and its related pages), as a technology is. What the game reads of it is in
 * docs/reference/game-code/encyclopedia-and-screens.md: its title (Description) and text (Summary) are text keys of its own;
 * Topic, which nothing reads but the table needs, is its title's key; its section (CivilopediaHeaderType), its place
 * (InsertBefore) and its advisor are its own boxes. AdvisorQuestion and the advisor's encyclopedia button are left
 * empty. Its text is written with the game's paragraph markup.
 */

import type { ConceptComponent } from '../types';
import { componentTypeName, toFileFragment, txtKey } from '../ids';
import { writableExtraColumns } from '../schema/managedColumns';
import { renderGameDataXml, type GameDataTable } from '../emit/xml';
import { renderSqlScript } from '../emit/sql';
import { asGameParagraphs } from '../vendor/domains/civ5/game-text';
import { FIVE_CAM_STAMP, ownValuesLine, pushExplain, viewsOfCtx, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { ownNamesIn } from '../itemView';
import { freshChildRows, itemWordsWriter } from './childRows';
import { projectTypes } from './projectRefs';
import { conceptDoesWords, placedAfter } from '../schema/concepts';
import { textOf } from '../types';

export function generateConcept(ctx: Ctx, page: ConceptComponent): GeneratedTextFile[] {
  const type = componentTypeName('concept', page, ctx.prefix);
  const file = toFileFragment(page);
  const t = ctx.text;

  const titleKey = t.add(txtKey(type, 'TITLE'), page.name);
  const text = textOf(page, 'Summary').trim();
  const textKey = t.add(txtKey(type, 'TEXT'), text ? asGameParagraphs(text) : page.name);

  // Its own boxes (section, place, advisor) and any other column it sets; the columns the app writes itself are left out
  // (an older or hand-made file may hold one; validation says so). A box set to "none" is written as nothing.
  const own = writableExtraColumns('Concepts', page.columns);
  const row: Record<string, string | number | boolean | null> = {
    Type: type,
    // Nothing reads it, but the table needs one.
    Topic: titleKey,
    Description: titleKey,
    Summary: textKey,
    ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== null && v !== '')),
  };
  // Placed before a page: also after the page before it, or the game may not keep the place (encyclopedia-and-screens.md K10.4).
  const after = placedAfter(ctx.project, ctx.prefix, type);
  if (after) row.InsertAfter = after;

  // Its related pages, written both ways (childTables/concepts.ts); a row naming another page of this mod goes in SQL,
  // after that page's row.
  const childRows = freshChildRows(page, { ConceptType: type }, itemWordsWriter(t, type), projectTypes(ctx), undefined, ownNamesIn(viewsOfCtx(ctx)));

  // Each box it sets, by its words (its section, place and advisor); then where that lists it.
  const values = ownValuesLine(ctx, Object.keys(own).map((column) => ({ table: 'Concepts', column, base: undefined, value: own[column], none: own[column] === null })));
  pushExplain(ctx, {
    title: `Civilopedia page: ${page.name}`,
    details: [...(values ? [values] : []), ...conceptDoesWords(ctx.project, page, ctx.prefix), ...childRows.details],
    technical: [
      `Name in the game: ${type}.`,
      `File: XML/Concept_${file}.xml${childRows.sqlStatements.length > 0 ? `; SQL/Concept_${file}.sql` : ''}.`,
      writesToWords(['Concepts', 'Concepts_RelatedConcept']),
    ],
  });

  const tables: GameDataTable[] = [{ name: 'Concepts', rows: [row] }, ...childRows.tables];
  return [
    { path: `XML/Concept_${file}.xml`, updateDatabase: true, content: renderGameDataXml(tables, `${FIVE_CAM_STAMP}\nCivilopedia page: ${page.name}`) },
    ...(childRows.sqlStatements.length > 0
      ? [
          {
            path: `SQL/Concept_${file}.sql`,
            updateDatabase: true,
            content: renderSqlScript({ header: `${FIVE_CAM_STAMP}\nCivilopedia page: ${page.name}, related pages of this mod.`, statements: childRows.sqlStatements }),
          },
        ]
      : []),
  ];
}
