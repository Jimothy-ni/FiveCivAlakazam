/**
 * Technology generator.
 *
 * A wholly new tech is authored as XML GameData rows (the Technologies row plus
 * its Technology_PrereqTechs), returned to the orchestrator to wrap in a Tech
 * XML file. Its icon is registered for DDS conversion.
 */

import { messageHead } from '../format';
import type { TechnologyComponent } from '../types';
import { atlasName, componentTypeName, toFileFragment, txtKey } from '../ids';
import { writableExtraColumns } from '../schema/managedColumns';
import type { GameDataTable } from '../emit/xml';
import { ATLAS_SIZES, ERAS as ERA_LIST } from '../schema/civ5data';
import { addIconAtlas, nameOf, pushExplain, viewsOfCtx, type Ctx, writesToWords } from './shared';
import { freshChildRows, itemWordsWriter, editedListTables } from './childRows';
import { projectTypes } from './projectRefs';
import { techLabel } from '../schema/tableFields/technologies';
import { columnLabel } from '../schema/tableFields';
import { techPrereqs } from '../schema/childTables/technologies';
import { techEra } from '../ownColumns';
import { markWorded } from './shared';
import { ownNamesIn } from '../itemView';
import { helpTextOf, textOf } from '../types';

export function generateTechnology(ctx: Ctx, tech: TechnologyComponent): { tables: GameDataTable[]; sqlStatements: string[] } {
  const techType = componentTypeName('technology', tech, ctx.prefix);
  const file = toFileFragment(tech);
  const t = ctx.text;

  const titleKey = t.add(txtKey(techType, 'TITLE'), tech.name);
  const helpKey = t.add(txtKey(techType, 'HELP'), helpTextOf(tech) || tech.name);
  const pediaKey = t.add(txtKey(techType, 'DESC'), textOf(tech, 'Civilopedia') || helpTextOf(tech) || tech.name);
  const quoteKey = t.add(txtKey(techType, 'QUOTE'), textOf(tech, 'Quote') || tech.name);

  const row: Record<string, string | number | boolean | null> = {
    Type: techType,
    Description: titleKey,
    Help: helpKey,
    Civilopedia: pediaKey,
    Quote: quoteKey,
    // Its own boxes: its cost, era and square (always set on a new one; its row is fresh) and every other column.
    Cost: tech.columns.Cost ?? null,
    Era: tech.columns.Era ?? null,
    GridX: tech.columns.GridX ?? null,
    GridY: tech.columns.GridY ?? null,
    PortraitIndex: 0,
    IconAtlas: atlasName(techType),
  };
  addIconAtlas(ctx, {
    atlas: atlasName(techType),
    sizes: ATLAS_SIZES.tech,
    name: `Tech${file}`,
    source: tech.assets.icon ? { kind: 'asset', assetId: tech.assets.icon } : { kind: 'placeholder' },
  });
  // Columns the app writes itself are left out (an older project may hold one; validation says so).
  Object.assign(row, writableExtraColumns('Technologies', tech.columns));

  const prereqs = techPrereqs(tech);
  if (prereqs.length === 0) {
    ctx.warnings.push({
      severity: 'warning',
      componentId: tech.id,
      field: 'Technology_PrereqTechs',
      message: `${messageHead(tech.name)}it requires no technology, so no line leads to it in the tech tree and players can research it from the first turn. Choose what it requires on Basics.`,
    });
  }

  // Child rows this technology adds (ItemEditBase.lists), written with its row; one naming a promotion or
  // anything else this mod makes in SQL goes in its own SQL file, which runs after that item exists.
  const childRows = freshChildRows(tech, { TechType: techType }, itemWordsWriter(t, techType), projectTypes(ctx), undefined, ownNamesIn(viewsOfCtx(ctx)));

  // Its cost, era and square are said on its first line.
  const W = (column: string) => columnLabel('Technologies', column);
  markWorded(ctx, 'Technologies', ['Cost', 'Era', 'GridX', 'GridY']);
  const leadsTo = tech.ext.leadsTo ?? [];
  const said = (column: string) => `${W(column).toLowerCase()} ${String(tech.columns[column] ?? 'not set yet')}`;
  const named = (types: string[]) => types.map(techLabel).join(', ');
  pushExplain(ctx, {
    title: `Technology: ${tech.name}`,
    details: [
      // Its era, square and cost, each led by its box's words (columnWords).
      `Added to the tech tree: ${W('Era').toLowerCase()} ${ERA_LIST.find((e) => e.type === techEra(tech))?.label ?? nameOf(ctx, techEra(tech))}; ${said('GridX')}, ${said('GridY')}; ${said('Cost')}.`,
      // What it requires is a list (format 8), worded with its other lists below.
      ...(prereqs.length > 0 ? [] : ['Requires nothing: it can be researched from the start.']),
      tech.assets.icon ? 'Your icon is resized for every place the game shows it.' : 'No icon imported yet: the game shows a plain stand-in until you import one.',
      ...(leadsTo.length > 0 ? [`Leads to: ${named(leadsTo)} now also ${leadsTo.length === 1 ? 'requires' : 'require'} it.`] : []),
      ...childRows.details,
    ],
    technical: [`Name in the game: ${techType}.`, `File: XML/Tech_${file}.xml${childRows.sqlStatements.length > 0 ? `; SQL/Tech_${file}.sql` : ''}.`, writesToWords([...new Set(['Technologies', 'Technology_PrereqTechs', ...editedListTables(tech)])])],
  });

  const tables: GameDataTable[] = [
    { name: 'Technologies', rows: [row] },
    // What it requires is in its lists (format 8); "Leads to": the base technology now also needs this one.
    ...childRows.tables,
    ...(leadsTo.length > 0 ? [{ name: 'Technology_PrereqTechs', rows: leadsTo.map((next) => ({ TechType: next, PrereqTech: techType })) }] : []),
  ];
  return { tables, sqlStatements: childRows.sqlStatements };
}
