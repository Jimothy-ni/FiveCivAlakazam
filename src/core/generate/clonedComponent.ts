/**
 * "Clone-and-author" generator for the tables that have no richer dedicated
 * editor: promotions, social policies, religious beliefs, game speeds,
 * difficulty levels, projects (like the Manhattan Project), city-states and city focuses. A new row is cloned via SQL from an existing one of the
 * same table (keeping the source's column defaults), given a fresh Type and
 * localized text, an optional icon, and the user's column changes on top —
 * exactly the pattern new units/buildings use, generalized via the shared
 * Base-Game Tweak metadata (table, valid rows, featured fields).
 *
 * The row's child-table rows are cloned too, so the new object is fully
 * functional rather than a hollow header: a game speed keeps its turn schedule
 * (GameSpeed_Turns), a difficulty its goodies/free techs, and a policy/belief
 * its full effect set. (A policy's two prerequisite tables are intentionally
 * skipped so a new policy starts unchained — position it with the Grid X/Y
 * fields instead of overlapping the row it was cloned from.)
 */

import { isGameColumn } from '../otherMods';
import { rewardGivesWords } from '../validate/ruinAndWonderRules';
import { defaultRewardMessage, processHelpText, projectDoneText, projectFocusText, projectStartText, resolutionHelpText, sessionWords } from '../modTexts';
import { itemView } from '../itemView';
import { possessive, quotedName, withoutArticle } from '../format';
import type { BasedRowComponent } from '../types';
import { writableExtraColumns } from '../schema/managedColumns';
import { componentTypeName, toFileFragment, txtKey } from '../ids';
import { cloneChildRowsStatements, cloneRowStatements, renderSqlScript, updateStatement } from '../emit/sql';
import { needsNoPrereqOr, prereqOrClears } from '../schema/promotionPrereqOr';
import { DB_TABLE_COLUMNS } from '../schema/civ5db.generated';
import { copiedChildTables } from '../schema/cloneCoverage';
import { gameTableOf } from '../schema/listTables';
import { tweakTargetInfo } from '../schema/tweaks';
import { addPortraitIcon, emptyCopiesNote, FIVE_CAM_STAMP, markWorded, nameOf, ownItemName, ownValuesLine, pictureJob, startingValue, pushExplain, quoted, viewsOfCtx, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { NEUTRAL_PROMOTION } from '../factory';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../schema/tableFields/promotions';
import { childRowsSql, itemWordsWriter, editedListTables, keptEffectsLine } from './childRows';
import { calendarWords, editsCalendar, isCalendarLine, itemCalendar, startYearOf } from '../schema/gameSpeedCalendar';
import { projectDoesWords, projectEndValue, whatMakesProject, whatNeedsProject } from '../schema/projects';
import { cityStateDoesWords } from '../schema/cityStates';
import { processDoesWords } from '../schema/processes';
import { goodyHutDoesWords, handicapDoesWords, unitCombatDoesWords } from '../schema/unitTypesAndRuins';
import { resolutionPick, YES_OR_NO } from '../schema/resolutions';
import { congressPictureFile, LEAGUE_NAME_BLANKS, leagueNameText, leagueNameWords, projectCompanions, projectProcessType, projectResolutionType, projectStarter } from '../schema/worldCongress';
import { victoryConditionWords } from '../schema/victories';
import { CONGRESS_PICTURES } from '../schema/victoryCongressWords';
import { pictureFitOf, pictureKindOf } from '../art/pictures';
import { helpTextOf, isNew, kindOf, noCopiedEffects, textOf } from '../types';

// Which child tables each cloned-row kind copies is declared once in the
// clone-coverage catalogue (src/core/schema/cloneCoverage) — including the
// deliberately-omitted Policy_PrereqPolicies/PrereqORPolicies, documented there —
// so the audit file's list of them can't drift from what this generator emits.

/**
 * A promotion's "needs one of these first" list (PromotionPrereqOr1…9) is
 * written whole by its editor: once it sets any slot, the slots it leaves out
 * are cleared, so a shorter list than the base promotion's does not keep the
 * base's extra entries (src/core/schema/promotionPrereqOr.ts, shared with a tweak).
 */
function promotionPrereqOrClears(c: BasedRowComponent, type: string): string[] {
  const cleared = prereqOrClears(c.columns, isNew(c, 'promotion') && c.ext.noPrereqOr);
  if (cleared.length === 0) return [];
  return [
    `-- Its "needs one of these first" list is its own: clear the slots it leaves empty.`,
    updateStatement('UnitPromotions', 'Type', type, Object.fromEntries(cleared.map((col) => [col, { rawSql: 'NULL' }]))),
  ];
}

/** What a victory needs, said plainly. */
function victoryDetails(value: (column: string) => unknown): string[] {
  const needs = victoryConditionWords(value);
  const wins = value('WinsGame');
  return [
    needs.length > 0 ? `A team wins it with ${needs.join(', and ')}. If its lists ask for buildings or projects, the team needs those too.` : 'It has no condition of its own; its lists may give it some.',
    // A Conquest victory ends the game through the capitals path whatever "Ends the game" says (CvGame.cpp 10387-10396).
    ...((wins === 0 || wins === false || wins === '0') && !(value('Conquest') === 1 || value('Conquest') === true || value('Conquest') === '1')
      ? ['It does not end the game: the first teams to meet it get the victory points of its awards.']
      : []),
  ];
}

/** "promotion" -> "Promotion", "gameSpeed" -> "GameSpeed", for file names. */
function capitalize(kind: string): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** Kinds whose lines already say all their lists as they end (what a focus yields, whose ruins give a reward, a calendar…). */
const SAYS_ITS_LISTS: ReadonlySet<string> = new Set(['process', 'unitCombat', 'goodyHut', 'cityState', 'gameSpeed', 'leagueName']);

export function generateClonedComponent(ctx: Ctx, c: BasedRowComponent): GeneratedTextFile[] {
  const info = tweakTargetInfo(c.area);
  const file = toFileFragment(c);
  const cap = capitalize(kindOf(c));
  const type = componentTypeName(c.area, c, ctx.prefix);
  const cols = new Set(DB_TABLE_COLUMNS[info.table] ?? []);
  const t = ctx.text;

  const overrides: Record<string, string | number | boolean | null> = { Type: type };
  // Localized text. The display *name* goes in the table's name column — which is
  // Description for most kinds but ShortDescription for beliefs (Beliefs.Description
  // is the effect text). Any secondary help/effect text goes in the other column.
  const nameCol = info.textColumn ?? 'Description';
  // What a city focus turns production into, and whether computer players choose it, as it ends:
  // its tooltip says the first when it has no help text of its own, rather than its name.
  const processView = isNew(c, 'process') ? itemView(c, viewsOfCtx(ctx)) : undefined;
  const processDoes = processView ? processDoesWords(processView.rows('Process_ProductionYields'), processView.rows('Process_Flavors')) : [];
  const processHelp = processView && processHelpText(processView.rows('Process_ProductionYields'));
  // A resolution's tooltip, when it has none of its own, says what it does from its numbers.
  const view13 = isNew(c, 'resolution') || isNew(c, 'victory') || isNew(c, 'leagueSession') ? itemView(c, viewsOfCtx(ctx)) : undefined;
  const resolutionHelp = view13 && isNew(c, 'resolution') ? resolutionHelpText((col) => view13.get(col), (t) => nameOf(ctx, t)) : undefined;
  // A World Congress project's words when finished, as the game's own projects' ("… has been completed").
  const projectHelp = isNew(c, 'leagueProject') ? projectDoneText(c.name) : undefined;
  // A special session's announcement, when it has none of its own: its name and what it sets.
  const sessionHelp = view13 && isNew(c, 'leagueSession') ? sessionWords(c.name, (col) => view13.get(col)) : undefined;
  // A ruin reward's message left blank: what it gives, worked out from its amounts.
  const helpText = helpTextOf(c) || processHelp || resolutionHelp || projectHelp || sessionHelp || (isNew(c, 'goodyHut') ? defaultRewardMessage(itemView(c, viewsOfCtx(ctx)), (type) => ownItemName(ctx, type)) : c.name);
  // A congress name's words are the game's text with its two blanks ([number], [city]).
  if (cols.has(nameCol)) overrides[nameCol] = isNew(c, 'leagueName') ? t.add(txtKey(type), leagueNameText(c.name), { words: c.name, blanks: LEAGUE_NAME_BLANKS }) : t.add(txtKey(type), c.name);
  // A victory's Hall of Fame line: its own words, else "<name>!" (the base's would name the base victory).
  if (isNew(c, 'victory')) overrides.VictoryStatement = t.add(txtKey(type, 'STATEMENT'), textOf(c, 'VictoryStatement').trim() || `${c.name}!`);
  // A resolution is voted on Yea or Nay, and its proposer picks what its effects read (schema/resolutions.ts).
  if (view13 && isNew(c, 'resolution')) {
    overrides.VoterDecision = YES_OR_NO;
    overrides.ProposerDecision = resolutionPick((col) => view13.get(col)).pick;
  }
  // A table whose name is Description and that also has a short name (a city-state's, for the title of its screens): the same name.
  if (nameCol === 'Description' && cols.has('ShortDescription') && overrides.Description) overrides.ShortDescription = overrides.Description;
  // An adjective ("Genevan"), from the item's own field, else its name: the base's would stay otherwise.
  if (cols.has('Adjective')) overrides.Adjective = t.add(txtKey(type, 'ADJ'), (c.area === 'cityState' && textOf(c, 'Adjective').trim()) || withoutArticle(c.name));
  const hasHelp = nameCol !== 'Description' ? cols.has('Description') : cols.has('Help');
  if (nameCol !== 'Description' && cols.has('Description')) {
    // Beliefs: Description holds the effect/help text.
    overrides.Description = t.add(txtKey(type, 'HELP'), helpText);
  } else if (cols.has('Help')) {
    overrides.Help = t.add(txtKey(type, 'HELP'), helpText);
  }
  // The encyclopedia text, else the help text; a table with no help text (a city-state) writes none rather than
  // keep the base's page or repeat the name (its page then shows no history).
  if (cols.has('Civilopedia')) overrides.Civilopedia = (textOf(c, 'Civilopedia') || hasHelp) ? t.add(txtKey(type, 'PEDIA'), textOf(c, 'Civilopedia') || helpText) : null;
  // Other text columns would keep pointing at the source row's text: a
  // promotion's Civilopedia entry title (PediaEntry) and a policy's Strategy.
  if (cols.has('PediaEntry') && overrides[nameCol]) overrides.PediaEntry = overrides[nameCol]!;
  if (cols.has('Strategy')) overrides.Strategy = t.add(txtKey(type, 'STRATEGY'), helpText);

  if (cols.has('IconAtlas') && c.assets.icon) {
    const atlas = addPortraitIcon(ctx, { type, name: `${cap}${file}`, assetId: c.assets.icon, overrides, promotion: isNew(c, 'promotion') });
    // A policy shows a second, "adopted" icon from IconAtlasAchieved; left alone
    // it would show the source policy's icon once adopted.
    if (cols.has('IconAtlasAchieved')) overrides.IconAtlasAchieved = atlas;
  }

  // A World Congress special session's or project's own picture, made at the game's size.
  const congressPicture = isNew(c, 'leagueSession') || isNew(c, 'leagueProject') ? CONGRESS_PICTURES[c.area] : undefined;
  const pictureAsset = congressPicture ? c.assets[congressPicture.place] : undefined;
  const pictureFile = congressPictureFile(c, ctx.project.properties.guid);
  if (congressPicture && pictureAsset && pictureFile) {
    const fileName = pictureFile;
    const kind = pictureKindOf(congressPicture.place)!;
    ctx.imageJobs.push(pictureJob(kind, pictureAsset, fileName, pictureFitOf(c.assets, congressPicture.place)));
    overrides[congressPicture.column] = fileName;
  }

  // Its column edits, applied on top of the clone, less the columns the app writes itself (its identity, texts and
  // icon: MANAGED_COLUMNS, refused by validation), as every generator of a new row writes them. A blank value (a row
  // added from the dropdown but never filled in) is treated as "not set" so we never emit `Column = ''`; validation
  // flags those instead.
  for (const [column, value] of Object.entries(writableExtraColumns(info.table, c.columns))) {
    if (value !== '') overrides[column] = value;
  }

  // A World Congress project's own city focus and starting resolution (schema/worldCongress.ts).
  const companions = isNew(c, 'leagueProject') ? projectCompanions(ctx.project, c.row.new, ctx.prefix) : undefined;
  const projectStatements: string[] = [];
  const projectDetails: string[] = [];
  if (companions && isNew(c, 'leagueProject')) {
    const processType = projectProcessType(type);
    const focusHelp = t.add(
      txtKey(processType, 'HELP'),
      projectFocusText(c.name)
    );
    overrides.Process = processType;
    if (companions.process) {
      projectStatements.push(
        '',
        `-- #) Its own city focus, a copy of ${companions.process}: civilizations put production into the project through it (CvPlayer::canMaintain).`,
        ...cloneRowStatements({
          table: 'Processes',
          keyColumn: 'Type',
          sourceType: companions.process,
          // Its tooltip in the production list says how to take part, as the game's own projects' do.
          overrides: { Type: processType, Description: overrides.Description ?? null, Help: focusHelp, Strategy: focusHelp },
          bumpIdColumn: 'ID',
        }),
        ...cloneChildRowsStatements({ table: 'Process_Flavors', parentColumn: 'ProcessType', sourceType: companions.process, newType: processType }),
        ...cloneChildRowsStatements({ table: 'Process_ProductionYields', parentColumn: 'ProcessType', sourceType: companions.process, newType: processType })
      );
    }
    const starters = projectStarter(ctx.project, type).own;
    if (starters.length > 0) {
      projectDetails.push(`Started by this mod’s resolution ${starters.map((s) => quotedName(s.name)).join(' or ')}.`);
    } else if (companions.resolution) {
      const resolutionType = projectResolutionType(type);
      const words = projectStartText(c.name);
      projectStatements.push(
        '',
        `-- #) The resolution that starts it, a copy of ${companions.resolution} (the same technology needed), named like it.`,
        ...cloneRowStatements({
          table: 'Resolutions',
          keyColumn: 'Type',
          sourceType: companions.resolution,
          overrides: { Type: resolutionType, Description: overrides.Description ?? null, Help: t.add(txtKey(resolutionType, 'HELP'), words), LeagueProjectEnabled: type },
          bumpIdColumn: 'ID',
        })
      );
      projectDetails.push(`Started by its own World Congress resolution ${quotedName(c.name)}, a copy of ${possessive(nameOf(ctx, companions.resolution))}.`);
    }
  }

  const statements = [
    `-- #) Clone ${c.row.new} into a new ${info.noun} (${type}) with your identity and changes.`,
    ...(c.row.new === NEUTRAL_PROMOTION ? [`-- ${NEUTRAL_PROMOTION} is only an empty starting row: it gives this promotion no bonus of its own.`] : []),
    ...cloneRowStatements({ table: info.table, keyColumn: 'Type', sourceType: c.row.new, overrides, bumpIdColumn: 'ID' }),
    ...(isNew(c, 'promotion') ? promotionPrereqOrClears(c, type) : []),
    ...projectStatements,
  ];

  const { copied: children, skipped: skippedChildTables } = copiedChildTables(kindOf(c), noCopiedEffects(c));
  if (children.length > 0) {
    statements.push('');
    statements.push(
      skippedChildTables.length > 0
        ? `-- #) Clone ${c.row.new}'s AI flavours only: this ${info.noun} starts with none of its effects.`
        : c.row.new === NEUTRAL_PROMOTION
          ? `-- #) Copy ${c.row.new}'s lists. The game has no rows in them.`
          : `-- #) Clone ${c.row.new}'s child-table rows so the new ${info.noun} carries its full effect.`
    );
    statements.push(...emptyCopiesNote(c.row.new, children.length));
    for (const child of children) {
      statements.push(...cloneChildRowsStatements({ table: gameTableOf(child.table), parentColumn: child.parentColumn, sourceType: c.row.new, newType: type }));
    }
  }

  // Another mod's columns are said and written by generate/otherMods.ts, after the item.
  const changed = Object.keys(c.columns).filter((k) => c.columns[k] !== '' && isGameColumn(info.table, k));
  // Child rows this item adds or removes (ItemEditBase.lists), after every other row is in place.
  // Words a list holds (a city-state's city names) are written as game text, a key per row.
  const childRows = childRowsSql(c, type, c.row.new, itemWordsWriter(t, type), {
    project: ctx.project,
    prefix: ctx.prefix,
  });
  statements.push(...childRows.statements);

  // A game speed's own calendar, in words.
  const speedLength =
    isNew(c, 'gameSpeed') && editsCalendar(c) ? [calendarWords(itemCalendar(c, ctx.project, ctx.prefix).steps, startYearOf(ctx.project))] : [];
  // What a project does when finished, said plainly: by itself it only counts.
  const quotedNames = (xs: { name: string }[]) => xs.map((x) => quotedName(x.name));
  const projectDoes =
    isNew(c, 'project')
      ? [projectDoesWords(projectEndValue(ctx.project, c, ctx.prefix), quotedNames(whatNeedsProject(ctx.project, type, ctx.prefix)), quotedNames(whatMakesProject(ctx.project, type)), ctx.project, ctx.prefix)]
      : [];
  // What a city-state does, and that it is in some games only.
  const cityStateDoes = isNew(c, 'cityState') ? cityStateDoesWords(ctx.project, c, ctx.prefix) : [];
  const base = nameOf(ctx, c.row.new);
  // What a unit type and a ruin reward are beyond their settings: their promotions, their difficulty levels.
  const kindDoes = isNew(c, 'unitCombat')
    ? unitCombatDoesWords(ctx.project, c, ctx.prefix, base)
    : isNew(c, 'goodyHut')
      ? [`Gives: ${rewardGivesWords(itemView(c, viewsOfCtx(ctx))).join(', ') || 'nothing'}.`, ...goodyHutDoesWords(ctx.project, c, ctx.prefix)]
      : isNew(c, 'handicap')
        ? handicapDoesWords(ctx.project, c, ctx.prefix)
        : [];
  // What it starts with, in words that fit the kind: a unit type takes only its base's promotions, nothing aimed at its units.
  const starts: Partial<Record<string, string>> = {
    unitCombat: `A new ${info.noun} whose units can take the promotions ${base} units can.`,
    goodyHut: `A new ${info.noun} based on ${base}: it starts with what it gives, its sound and the difficulty levels whose ruins give it.`,
  };
  // Each box it sets, from the base's value to the new one ("Combat strength (%) 0 → 15"); a promotion's
  // "needs one of these first" list is said apart, as one list.

  const own = ownValuesLine(
    ctx,
    changed
      .filter((k) => !(isNew(c, 'promotion') && PROMOTION_PREREQ_OR_COLUMNS.includes(k)))
      .map((k) => ({ table: info.table, column: k, base: startingValue(ctx, c, k), value: c.columns[k], none: c.columns[k] === null }))
  );
  const prereqOrChanged = isNew(c, 'promotion') && changed.some((k) => PROMOTION_PREREQ_OR_COLUMNS.includes(k));
  // The nine slots are one list, worded as one line below.
  if (prereqOrChanged) markWorded(ctx, info.table, PROMOTION_PREREQ_OR_COLUMNS);
  pushExplain(ctx, {
    title: `${info.label}: ${c.name}`,
    details: [
      ...(isNew(c, 'leagueName') ? [] : [c.row.new === NEUTRAL_PROMOTION ? 'Starts empty: it does only what is set on it.' : starts[c.area] ?? `A new ${info.noun} based on ${base}: it starts with its settings${children.length > 0 ? ' and effects' : ''}.`]),
      ...(own ? [own] : []),
      ...(prereqOrChanged ? [`Needs one of these first: ${changed.filter((k) => PROMOTION_PREREQ_OR_COLUMNS.includes(k)).map((k) => nameOf(ctx, String(c.columns[k]))).join(' or ')}.`] : []),
      // A congress name is its words: said as players read them (the session count, the host's capital).
      ...(isNew(c, 'leagueName')
        ? [`Another name the World Congress may take when its host changes: “${leagueNameWords(c.name)}”, the number counting the host’s sessions in a row.`]
        : changed.length === 0 && (c.lists === undefined || Object.keys(c.lists).length === 0)
          ? [c.row.new === NEUTRAL_PROMOTION ? 'Nothing is set yet, so it does nothing.' : `No changes yet: it is the same as ${base}.`]
          : []),
      ...(skippedChildTables.length > 0
        ? [
            isNew(c, 'victory')
              ? `Starts without ${possessive(base)} lists (the buildings and projects it needs, its awards); its conditions are still copied.`
              : `Starts without ${possessive(base)} extra effects (its yields, bonuses and other lists); its basic values are still copied.`,
          ]
        : []),
      ...(changed.length > 0 || Object.keys(c.lists ?? {}).length > 0 ? (SAYS_ITS_LISTS.has(c.area) ? [] : keptEffectsLine(c, itemView(c, viewsOfCtx(ctx)), base)) : []),
      ...(isNew(c, 'promotion') && needsNoPrereqOr(c.columns, c.ext.noPrereqOr) ? [`Needs no promotion first, unlike ${base}.`] : []),
      ...speedLength,
      ...projectDoes,
      ...cityStateDoes,
      ...processDoes,
      ...kindDoes,
      ...(isNew(c, 'resolution') && resolutionHelp && !helpTextOf(c) ? [`Its tooltip, written from its effects: ${quoted(resolutionHelp)}`] : []),
      ...(view13 && isNew(c, 'victory') ? victoryDetails((col) => view13.get(col)) : []),
      ...projectDetails,
      // A calendar said whole (speedLength) is not said again row by row.
      ...childRows.details.filter((d) => !speedLength.length || !isCalendarLine(d)),
    ],
    technical: [
      `Name in the game: ${type}.`,
      `File: SQL/${cap}_${file}.sql, which copies ${c.row.new} when the game loads.`,
      writesToWords([...new Set([info.table, ...children.map((x) => gameTableOf(x.table)), ...editedListTables(c)])], `${changed.length > 0 ? `; settings changed: ${changed.join(', ')}` : ''}`),
    ],
  });

  return [
    {
      path: `SQL/${cap}_${file}.sql`,
      updateDatabase: true,
      content: renderSqlScript({
        header: `${FIVE_CAM_STAMP}\nNew ${info.noun} "${c.name}" (${type}), based on ${c.row.new}.`,
        statements,
      }),
    },
  ];
}
