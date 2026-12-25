/**
 * A leaning of every computer player: one strategy row of this mod's own, written fresh as
 * GameData XML, with its two lists. Which table, and why each column is written as it is, is in
 * src/core/schema/aiLeanings.ts (docs/reference/game-code/setup-lists-and-strategies.md, "What 5CAM offers: how the computer plays").
 */

import type { AiLeaningComponent } from '../types';
import { textOf } from '../types';
import { componentTypeName, toFileFragment, txtKey } from '../ids';
import { renderGameDataXml, type GameDataTable } from '../emit/xml';
import { FIVE_CAM_STAMP, ownValuesLine, pushExplain, viewsOfCtx, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { ownNamesIn } from '../itemView';
import { childRowTables } from './childRows';
import { AI_LEANING_LISTS, AI_LEANING_MANAGED, aiLeaningTables, aiLeaningWhoWords } from '../schema/aiLeanings';

export function generateAiLeaning(ctx: Ctx, leaning: AiLeaningComponent): GeneratedTextFile[] {
  const type = componentTypeName('aiLeaning', leaning, ctx.prefix);
  const file = toFileFragment(leaning);
  const who = leaning.ext.who;
  const t = aiLeaningTables(who);

  // Its own boxes (from and until a technology, not before a turn, its advisor), less the columns 5CAM writes itself.
  const managed = new Set<string>(AI_LEANING_MANAGED);
  const own = Object.fromEntries(Object.entries(leaning.columns).filter(([c, v]) => !managed.has(c) && v !== null && v !== ''));
  const advice = textOf(leaning, 'AdvisorCounsel').trim();
  const row: Record<string, string | number | boolean | null> = {
    Type: type,
    // Who runs it: city-states are left out, or (written as a military strategy) the only ones.
    NoMinorCivs: who === 'civilizations' ? 1 : 0,
    ...(who === 'cityStates' ? { OnlyMinorCivs: 1 } : {}),
    // Tested every turn, so a technology it goes out of date with switches it off; with 0 it would never be tested again.
    CheckTriggerTurnCount: 1,
    MinimumNumTurnsExecuted: 1,
    WeightThreshold: 0,
    ...own,
    ...(advice ? { AdvisorCounsel: ctx.text.add(txtKey(type, 'ADVICE'), advice) } : {}),
  };

  // Its lists, stored under the economic tables' names, written to the table it goes in (aiLeanings.ts).
  const lists = childRowTables(leaning, { AIEconomicStrategyType: type }, undefined, undefined, ownNamesIn(viewsOfCtx(ctx)));
  const rename: Record<string, string> = { [AI_LEANING_LISTS.player]: t.player, [AI_LEANING_LISTS.city]: t.city };
  const tables: GameDataTable[] = [
    { name: t.main, rows: [row] },
    ...lists.tables.map((tb) => ({
      ...tb,
      name: rename[tb.name] ?? tb.name,
      rows: tb.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k === 'AIEconomicStrategyType' ? t.parent : k, v]))),
    })),
  ];

  const values = ownValuesLine(
    ctx,
    Object.keys(own).map((column) => ({ table: 'AIEconomicStrategies', column, base: undefined, value: own[column] }))
  );
  pushExplain(ctx, {
    title: `Leaning of every computer player: ${leaning.name}`,
    details: [
      `For ${aiLeaningWhoWords(leaning)}, from ${own.TechPrereq || own.FirstTurnExecuted ? 'the turn or technology you set' : 'the start of the game'}${own.TechObsolete ? ' until they know the technology that ends it' : ''}.`,
      ...(values ? [values] : []),
      ...lists.details,
      ...(advice ? [who === 'cityStates' || !own.Advisor
        ? `Advice saved but never shown: “${advice}”.`
        : `Your advisor says while it is on for you: “${advice}”.`] : []),
    ],
    technical: [
      `Name in the game: ${type} (${who === 'cityStates' ? 'a military' : 'an economic'} strategy whose name the game’s code does not know, so it is always on).`,
      `File: XML/Leaning_${file}.xml.`,
      writesToWords([t.main, t.player, t.city]),
    ],
  });

  return [{ path: `XML/Leaning_${file}.xml`, updateDatabase: true, content: renderGameDataXml(tables, `${FIVE_CAM_STAMP}\nLeaning of every computer player: ${leaning.name}`) }];
}
