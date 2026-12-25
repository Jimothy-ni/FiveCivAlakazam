/** Tweak validation. */

import { listOfOtherMod, notAddedWords, setByOtherMod } from './otherMods';
import { isGameColumn } from '../otherMods';
import { checkMusic } from './civilizationMusic';
import { checkAdvisor } from './validateAiLeaning';
import { REFUSED_COLUMNS } from '../schema/gameLimits';
import { addedByMod, ruleDoesNothing, ruleReadsWholeNumbers, ruleRefusal, ruleTitleByName } from '../schema/ruleTopics';
import { rulePairIssues } from './rulePairs';
import { dormantRuleAwake, dormantValue, ruleDormancy } from '../dormantRules';
import { isStrategyArea } from '../schema/aiStrategies';
import { textOf } from '../types';
import { andList, withArticle, messageHead, quotedName, possessive } from '../format';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { gameRowView, improvementRowsFor, itemView, ownNamesIn } from '../itemView';
import { tweakColumnLabel } from '../schema/tweakLabels';
import { addedRowPlace } from './childRows';
import { slowBuildWarning, slowBuildersOf } from '../schema/childTables/builds';
import type { TweakComponent } from '../types';
import { beyondGameWhole, componentChecks, viewsOf, type V } from './shared';
import { isNumeric } from './numbers';
import { CIVILIZATION_COLOURS, columnSetChoice, DEFINE_BY_NAME, POST_DEFINE_NAMES, postDefineWhy, tweakTargetInfo } from '../schema/tweaks';
import { gameNameOf } from '../generate/shared';
import { changeIconWords, fieldLabel } from '../schema/fieldLabels';
import { AREA_KIND } from '../schema/tweaks';
import { DB_CIVILIZATIONS } from '../schema/civ5db.generated';
import { baseChildColumns } from '../schema/baseRows';
import { childTableSpec, describeChildKey, keptBaseRowsOf, keyIsYield, sameChildKey } from '../schema/childTables';
import { projectChecks, spaceshipUnitCheck } from '../schema/projects';
import { policyBranchChecks } from './policyBranches';
import { cityStateChecks } from '../schema/cityStates';
import { routeChecks } from '../schema/routes';
import { fixedListChecks } from '../schema/fixedLists';
import { POST_DEFINE_BY_NAME, POST_DEFINE_LEFT_OUT_BY_NAME, postDefineChoices } from '../schema/postDefines';
import { conceptChecks } from '../schema/concepts';
import { rankingChecks } from '../schema/historicRankings';
import { blanksWarning } from '../schema/worldCongress';
import { SPACESHIP_ICONS } from '../schema/childTables/victories';
import { TABLE_FIELDS, columnGroupColumns } from '../schema/tableFields';
import { STRAY_LISTS_FIELD, tweakExtraGroups } from '../schema/tweaks';
import { areaAssets, changeText, changeTextColumn } from '../schema/areas';
import { textKey } from '../types';
import { listWords } from '../schema/listWords';
import { checkWonderPicture } from './wonderPicture';
import { ownIconColumns, ownIconColumnsByPlace } from '../schema/areas';
import { isTweak } from '../types';
import { isYes } from '../yes';

/**
 * A change's own icon at `place` (areas.ts `changeIcons`): missing from the project's assets is an error; smaller than
 * the largest size the game shows it at (`AreaIcon.shows`) a warning (it is enlarged and looks soft; the build then adds none: IconJob
 * `sizeChecked`). Both at the picker's key, `assets.<place>`, for "Go to".
 */
function checkChangeIcon(v: V, c: TweakComponent, place: string, label: string, largest: number, checks: ReturnType<typeof componentChecks>): void {
  const assetId = c.assets[place];
  if (!assetId) return;
  const field = `assets.${place}`;
  if (!v.assetIds.has(assetId)) {
    checks.err(`the picture imported for “${label}” is missing from the project folder. Import it again, or remove it.`, field);
    return;
  }
  const asset = v.project?.assets.find((a) => a.id === assetId);
  if (asset && Math.max(asset.width, asset.height) < largest) {
    checks.warn(`the picture for “${label}” is ${asset.width}×${asset.height}, smaller than the ${largest}×${largest} the game shows at its largest, so it will be enlarged and look soft. Import one at least ${largest} pixels across.`, field);
  }
}

export function validateTweak(v: V, c: TweakComponent): void {
  const checks = componentChecks(v, c);
  const { err, warn, checkColumnValue } = checks;
  const info = tweakTargetInfo(c.area);
  // A column set by a pick of several columns (a civilization's city look) is shown by that pick: its problems go there.
  const boxOf = (column: string) => (c.area === 'defines' ? column : (info.columnSets ?? []).find((set) => set.columns.includes(column))?.field ?? column);
  if (c.area === 'defines') {
    for (const name of Object.keys(c.columns)) {
      const define = DEFINE_BY_NAME.get(name);
      // A rule is named by its title, with its game name for modders.
      const rule = `“${ruleTitleByName(name)}” (Modders: ${name})`;
      const value = c.columns[name];
      const refused = value === null || value === '' ? undefined : ruleRefusal(name, Number(value), addedByMod(v.project?.components ?? []));
      if (value === null) {
        err(`${rule} is set to nothing; a rule always has a value. Type one, or remove it to keep the game’s.`, name);
      } else if (!define) {
        err(`it sets a rule the game does not have (Modders: ${name}), so that would do nothing. Remove it.`, name);
      } else if (POST_DEFINE_NAMES.has(name)) {
        // The game overwrites these after mods load (CvDllDatabaseUtility.cpp 196-234).
        err(`${rule} cannot be changed here: ${postDefineWhy(name)}. Remove it from the game rules.`, name);
      } else if (isNumeric(define.value) && value !== '' && !isNumeric(value)) {
        // Every number rule is read as a number; text stored there reads as 0.
        err(`${rule} takes a number (the game’s value is ${define.value}), but it is set to “${String(value)}”. Type a number.`, name);
      } else if (value !== '' && ruleReadsWholeNumbers(name) && !Number.isInteger(Number(value))) {
        // The game reads it with getDefineINT, which cuts a fraction (CvGlobals.cpp getDefineValue(int&), GetInt).
        err(`${rule} is ${String(value)}, but the game reads this rule as a whole number only: ${String(value)} is read as ${Math.trunc(Number(value))}. Type a whole number.`, name);
      } else if (value !== '' && ruleReadsWholeNumbers(name) && beyondGameWhole(value)) {
        err(`${rule} is ${beyondGameWhole(value)}, or remove it to keep the game’s ${define.value}.`, name);
      } else if (refused) {
        // A value the game cannot take: a divisor of 0, a random roll below 0, a power that runs past its whole numbers
        // (ruleTopics.ts ruleRefusal). An unused or guarded rule has none: it falls to "does nothing" below.
        (refused.soft ? warn : err)(`${rule} ${refused.why}, or remove it to keep the game’s ${define.value}.`, name);
      } else {
        // A rule that changes nothing (ruleTopics.ts): worded as a column that does nothing is.
        const nothing = ruleDoesNothing(name);
        const dormant = ruleDormancy(name);
        if (nothing?.severity === 'error') err(`${rule} cannot be changed: ${nothing.why}. Remove it.`, name);
        else if (nothing) warn(`${rule} does nothing in the game: ${nothing.why}. Remove it unless you want it for another mod.`, name);
        // A dormant rule: the game has no row it acts on, but a mod can add one; said only while this
        // mod has none (dormantRules.ts).
        else if (dormant && dormantValue(name, value) && !dormantRuleAwake(name, v.project, viewsOf(v))) warn(`${rule} does nothing unless ${dormant.needs}; none does yet. Remove it unless you mean to add one, or want it for another mod.`, name);
      }
    }
    for (const { severity, field, message } of rulePairIssues(Object.keys(c.columns), v.project?.components ?? [c], viewsOf(v))) (severity === 'error' ? err : warn)(message, field);
    // A game speed of this mod that cuts the "Who is winning" turns to 0 is refused on the speed, where its unit cost
    // is set (itemRules.ts gameSpeed.divisors).
  } else {
    if (!c.row.existing) {
      err(`pick the ${info.noun} to change.`, 'row');
    } else if (c.area === 'postDefine' && POST_DEFINE_LEFT_OUT_BY_NAME.has(c.row.existing)) {
      // A rule nothing reads (a hand edit; the picker does not offer it).
      err(`the rule ${c.row.existing} is not offered, as changing it does nothing: ${POST_DEFINE_LEFT_OUT_BY_NAME.get(c.row.existing)!.reason} Remove this change.`, 'row');
    } else if (!info.types.has(c.row.existing)) {
      err(`${c.row.existing} is not ${withArticle(info.noun)} in the game.`, 'row');
    } else {
      // The game item it changes ships with an expansion or pack: the mod requires it, unless chosen otherwise.
      v.checkPackage(c.id, c.name, `the ${info.noun} it changes (${gameNameOf(c.row.existing)})`, info.requiresPackage(c.row.existing), 'row', 'the change does nothing');
    }
    const columnSet = new Set(info.columns);
    for (const column of Object.keys(c.columns)) {
      // A column refused for the game's reason (gameLimits.ts REFUSED_COLUMNS) is said with that reason, not as one the
      // app cannot change: a map size's Advanced Start points do nothing, a warning.
      // A column another mod adds, which this change can set: checked with that mod's settings (validate/otherMods.ts).
      if (!columnSet.has(column) && setByOtherMod(v.project, c, info.table, column)) continue;
      if (!columnSet.has(column) && !REFUSED_COLUMNS[info.table]?.[column]) {
        err(`it changes “${tweakColumnLabel(info, column)}”, a setting 5CAM cannot change for ${withArticle(info.noun)} (Modders: ${info.table}.${column}). Remove it.${isGameColumn(info.table, column) ? '' : notAddedWords(v.project)}`, column);
      } else {
        checkColumnValue(info.table, column, c.columns[column]!, boxOf(column));
      }
    }
    // Traps from the game's code (docs/reference/game-code/terrain-and-specialists.md): the values the row ends with
    // (its own, else the game's after this mod's earlier changes to it).
    const view = itemView(c, viewsOf(v));
    const ends = (_table: string, column: string): unknown => view.get(column);
    const on = isYes;
    if (isStrategyArea(c.area)) {
      checkAdvisor(c, err);
      const onlyMinors = c.area === 'militaryStrategy' && on(view.get('OnlyMinorCivs'));
      if (textOf(c, 'AdvisorCounsel').trim()) {
        if (onlyMinors) warn('only city-states can run this strategy, so a player cannot see its advice.', 'texts.AdvisorCounsel');
        else if (!view.get('Advisor')) warn('no advisor is chosen, so this advice will never be shown. Choose an advisor or remove the advice.', 'Advisor');
      }
      // Both exclusions are evaluated before testing the strategy (CvMilitaryAI.cpp 2417–2423).
      if (onlyMinors && on(view.get('NoMinorCivs')) && (view.changed('OnlyMinorCivs') || view.changed('NoMinorCivs'))) {
        warn('“Only for city-states” and “Not for city-states” are both on. No player can run this strategy. Switch one off to let it run.', view.changed('OnlyMinorCivs') ? 'OnlyMinorCivs' : 'NoMinorCivs');
      }
      if ((view.changed('TechPrereq') || view.changed('TechObsolete')) && view.get('TechPrereq') && view.get('TechPrereq') === view.get('TechObsolete')) {
        warn('this strategy starts and goes out of date with the same technology. It can never start. Choose a different technology or remove one.', view.changed('TechObsolete') ? 'TechObsolete' : 'TechPrereq');
      }
    }
    if (c.area === 'feature') {
      // Told on the change that makes it so, not on every other change to the same feature.
      const turned = view.changed('NaturalWonder');
      const wasWonder = on(BASE_MAIN.Features?.rows[c.row.existing]?.NaturalWonder ?? BASE_MAIN.Features?.usual.NaturalWonder);
      const isWonder = on(ends('Features', 'NaturalWonder'));
      if (turned && isWonder && !wasWonder) {
        warn('every tile of it now counts as a natural wonder: each one found gives happiness and a message, and abilities and beliefs about natural wonders count every tile.', 'NaturalWonder');
      } else if (turned && wasWonder && !isWonder) {
        warn('it is no longer a natural wonder: its tiles yield nothing while impassable, and its finder gold and passing promotion stop.', 'NaturalWonder');
      }
      if ((view.changed('YieldNotAdditive') || view.editsList('Feature_YieldChanges')) && on(ends('Features', 'YieldNotAdditive')) && view.rows('Feature_YieldChanges').length === 0) {
        warn('its yields replace the land’s, but it has none of its own, so its tiles make nothing from their land. Add yields, or turn “Its yields replace the land’s” off.', 'YieldNotAdditive');
      }
    }
    // A game wonder's own picture and its corner (./wonderPicture.ts).
    if (c.area === 'building') checkWonderPicture(c, checks);
    // A game civilization's map and Dawn of Man pictures, a game leader's still scene (art/pictures.ts).
    for (const { place, icon } of areaAssets(c.area, 'existing')) {
      const label = icon ? changeIconWords(c.area, place).label : (fieldLabel('tweak', `assets.${place}`)?.label ?? place);
      if (icon) checkChangeIcon(v, c, place, label, icon.shows, checks);
      // A lone symbol or adopted icon fills a grid at the row's own place; one an older file sets past it shows nothing.
      const at = icon?.fill && c.assets[place] && !c.assets[icon.sharesIndexWith ?? ''] ? Number(c.columns[icon.index] ?? NaN) : NaN;
      if (icon?.fill && at >= icon.fill.perRow * icon.fill.perColumn) {
        checks.warn(`“${label}” is drawn at the game’s own place for it, but this change also sets that place to ${at}, where nothing is drawn. Remove that setting, or import an icon too.`, `assets.${place}`);
      }
      else if (place !== 'wonderSplash') checks.checkPicture(c.assets, place, label, `assets.${place}`);
    }
    if (c.area === 'specialist' && Number(ends('Specialists', 'GreatPeopleRateChange') ?? 0) > 0 && !ends('Specialists', 'GreatPeopleUnitClass')) {
      warn('its Great Person points lead to no Great Person, so they do nothing. Set “Great Person it leads to”.', 'GreatPeopleRateChange');
    }
    // A terrain's building time at -100 or below: refused by its box's limit and the reason with it (tableFields/changeOnly.ts).
    // Finder gold and the passing promotion work only on a natural wonder (CvPlot::setRevealed, CvUnit::setXY).
    if (c.area === 'feature') {
      const wonder = ends('Features', 'NaturalWonder');
      if (!on(wonder)) {
        for (const column of ['FirstFinderGold', 'AdjacentUnitFreePromotion']) {
          const v = c.columns[column];
          if (v !== undefined && v !== '' && v !== 0 && v !== '0') {
            warn(`“${tweakColumnLabel(info, column)}” only works on a natural wonder, and this is not one, so it does nothing. Turn on “It is a natural wonder”, or clear it.`, column);
          }
        }
      }
    }
    // A game unit that now adds a project: its kind needs a limit per player (CvPlayer::canTrain).
    if (c.area === 'unit' && c.columns.SpaceshipProject) {
      const cls = BASE_MAIN.Units?.rows[c.row.existing]?.Class ?? BASE_MAIN.Units?.usual.Class;
      const spaceship = spaceshipUnitCheck(c.columns.SpaceshipProject, typeof cls === 'string' ? cls : undefined);
      if (spaceship) err(spaceship, 'SpaceshipProject');
    }
    if (c.area === 'civilization') checkMusic(v, c, checks);
    // A game project's traps: only those of what the change sets, so the
    // Manhattan Project's own nukes are not reported.
    if (c.area === 'project' && c.row.existing) {
      // A list counts as changed when the change edits its rows.
      const changed = (column: string) =>
        (column in c.columns && c.columns[column] !== '') || (c.lists?.[column]?.added?.length ?? 0) + (c.lists?.[column]?.removed?.length ?? 0) > 0;
      for (const check of projectChecks((column) => view.get(column), changed, {
        ownType: c.row.existing,
        target: c.row.existing,
        project: v.project,
        prefix: v.prefix,
      })) {
        (check.severity === 'error' ? err : warn)(check.message, check.field, check.needs ? addedRowPlace(c, check.field, 'PrereqProjectType', check.needs) : undefined);
      }
    }
    // A pick that sets several columns together (a city look, whose land): the columns end as one of its choices,
    // since a mixed set is not known to work (civilization-starts.md C4).
    const iconColumns = ownIconColumns(c);
    // Two changes of this mod to one row both writing an icon's column: the later in the list wins (its file runs
    // after, generate/order.ts), so the earlier one's picture is never seen. Said once, on the later one, at its
    // picker; overlappingChanges.ts leaves own icons to this check. The earlier one's picture is its own icon or a game
    // picture it picks by columns (a column set such as "Picture"), and so is the later one's.
    const earlier = (() => {
      if (!c.row.existing) return [];
      const index = v.project?.components.indexOf(c) ?? -1;
      return (v.project?.components ?? []).slice(0, Math.max(0, index)).filter((o): o is TweakComponent => isTweak(o) && o.area === c.area && o.row.existing === c.row.existing);
    })();
    const picked = (o: TweakComponent) => new Set(Object.keys(o.columns).filter((col) => o.columns[col] !== '' && info.columnSets?.some((set) => set.columns.includes(col))));
    const atlas = (col: string) => !/Index|Offset/.test(col);
    for (const [place, cols] of ownIconColumnsByPlace(c)) {
      for (const o of earlier) {
        const theirs = new Set([...ownIconColumns(o), ...picked(o)]);
        if (![...cols].some((col) => theirs.has(col) && atlas(col))) continue;
        const label = changeIconWords(c.area, place).label;
        warn(`its “${label}” replaces what your earlier change ${quotedName(o.name)} gives the same ${info.noun} there (${c.assets[place] ? 'its own picture' : 'made from its icon'}): the change lower in the list wins, so ${possessive(quotedName(o.name))} is never seen. Remove one, or keep both pictures in one change.`, `assets.${c.assets[place] ? place : 'icon'}`);
      }
    }
    for (const set of info.columnSets ?? []) {
      if (!set.columns.some((col) => col in c.columns && c.columns[col] !== '') || set.columns.every((col) => iconColumns.has(col))) continue;
      for (const o of earlier) {
        const theirs = ownIconColumns(o);
        if (!set.columns.some((col) => theirs.has(col) && atlas(col))) continue;
        const label = fieldLabel(AREA_KIND[c.area] ?? 'tweak', set.field)?.label ?? fieldLabel('tweak', set.field)?.label ?? set.field;
        warn(`its “${label}” replaces the icon your earlier change ${quotedName(o.name)} gives the same ${info.noun}: the change lower in the list wins, so ${possessive(quotedName(o.name))} icon is never seen. Remove one, or keep both in one change.`, set.field);
      }
    }
    for (const set of info.columnSets ?? []) {
      if (!set.columns.some((col) => col in c.columns)) continue;
      // Not used while its own icon writes the same columns (its box says so): not checked, as a leader's scene is not.
      if (set.columns.every((col) => iconColumns.has(col))) continue;
      const pick = columnSetChoice(set, (col) => ends(info.table, col));
      if (pick && (set.field === 'gamePicture' || set.field === 'gameFlag')) {
        v.checkPackage(c.id, c.name, `the picture of ${pick.label}`, info.requiresPackage(pick.value), set.field, 'the picture may be missing');
      }
      if (!pick) {
        const kind = AREA_KIND[c.area];
        const label = (kind && fieldLabel(kind, set.field)?.label) || fieldLabel('tweak', set.field)?.label || set.field;
        err(`“${label}” is set to a mix that is none of its choices${set.mixWhy ? `: ${set.mixWhy}` : ''}. Choose one of them.`, set.field);
      }
    }
    // A game civilization's colours: one of the game's pairs, and which other civilization of the game has it too.
    if (c.area === 'civilization' && c.row.existing && 'DefaultPlayerColor' in c.columns) {
      const colour = c.columns.DefaultPlayerColor;
      const choices = CIVILIZATION_COLOURS.options;
      const of = choices.find((o) => o.value === colour);
      if (!of) {
        err(`its colours are not one of the pairs the game’s civilizations use (Modders: ${String(colour ?? 'none')}). Choose one from the list.`, 'DefaultPlayerColor');
      } else {
        // The other civilizations' colours as this mod leaves them: two that swap theirs do not match.
        const owners = DB_CIVILIZATIONS.filter((x) => x.type !== c.row.existing && gameRowView('civilization', x.type, viewsOf(v)).get('DefaultPlayerColor') === colour);
        if (owners.length > 0) warn(`it now has the colours of ${owners.map((x) => x.label).join(' and ')}, so the two look alike in a game that has both.`, 'DefaultPlayerColor');
      }
    }
    // A game city-state's traps (city-states.md Parts 2, 3 and 9).
    if (c.area === 'cityState' && c.row.existing) {
      for (const check of cityStateChecks(v.project, v.prefix, { change: c })) (check.severity === 'error' ? err : warn)(check.message, check.field);
    }
    // The road's and railroad's traps (religions-great-works-routes.md, Part 8).
    if (c.area === 'route' && c.row.existing) {
      for (const check of routeChecks(view)) (check.severity === 'error' ? err : warn)(check.message, check.field);
    }
    // A yield's, a game option's and the turn timer's traps (setup-lists-and-strategies.md).
    if (c.row.existing) {
      for (const check of fixedListChecks(c.area, c.row.existing, view)) (check.severity === 'error' ? err : warn)(check.message, check.field);
    }
    // A rule the game sets after loading: the game looks its row up by name in the rule's one
    // table (CvDllDatabaseUtility.cpp 217) and sets nothing when it finds none.
    const postDefine = c.area === 'postDefine' && c.row.existing ? POST_DEFINE_BY_NAME.get(c.row.existing) : undefined;
    if (postDefine && c.columns.Key !== undefined && c.columns.Key !== null && c.columns.Key !== '') {
      const key = c.columns.Key;
      if (typeof key !== 'string' || !postDefineChoices(postDefine.name, v.project, v.prefix).some((ch) => ch.value === key)) {
        err(
          `“${postDefine.label}” is set to something that neither the game nor this mod has (Modders: ${String(key)}), so the rule would not be set at all. Choose one from the list, or empty the box to keep the game’s.`,
          'Key'
        );
      }
    }
    // A game encyclopedia page's traps (encyclopedia-and-screens.md K7, K9, K10).
    if (c.area === 'concept' && c.row.existing) {
      for (const check of conceptChecks(v.project, v.prefix, { change: c })) (check.severity === 'error' ? err : warn)(check.message, check.field);
    }
    // A row known by a text key (an end-of-game rank): its name and quote columns are its identity, never set as columns.
    const inPlace = tweakTargetInfo(c.area).textsInPlace ? [tweakTargetInfo(c.area).textColumn, tweakTargetInfo(c.area).helpColumn].filter((x): x is string => !!x && x in c.columns) : [];
    for (const column of inPlace) {
      err(`it has a hidden setting for its ${column === tweakTargetInfo(c.area).textColumn ? 'name' : 'words'} (Modders: ${column}), left by a change to the project file outside 5CAM. The game knows the ${tweakTargetInfo(c.area).noun} by it, so it is not written. Remove it, and type the new words in the boxes instead.`, column);
    }
    // An end-of-game rank's score out of order (encyclopedia-and-screens.md Part 5).
    if (c.area === 'historicRanking' && c.row.existing) {
      for (const check of rankingChecks(v.project, c)) (check.severity === 'error' ? err : warn)(check.message, check.field);
    }
    // The Science victory without a row for a spaceship part: the Victory Progress screen stops with an error for a part no
    // victory lists (VictoryProgress.lua 487-489). Only a change can remove the game's rows, so it stays here (ONE_MODE_RULES).
    if (c.area === 'victory' && c.row.existing === 'VICTORY_SPACE_RACE' && (c.lists?.Project_VictoryThresholds?.removed?.length ?? 0) > 0) {
      const listed = new Set(view.rows('Project_VictoryThresholds').map((r) => String(r.ProjectType)));
      const elsewhere = new Set((v.project?.components ?? []).filter((x) => x.area === 'victory' && x !== c).flatMap((x) => (x.lists?.Project_VictoryThresholds?.added ?? []).map((r) => String(r.ProjectType))));
      const gone = Object.keys(SPACESHIP_ICONS).filter((p) => !listed.has(p) && !elsewhere.has(p));
      if (gone.length > 0)
        warn(`the Victory Progress screen stops with an error when a spaceship part is on no victory’s list. Put back ${andList(gone.map(gameNameOf))}, or add ${gone.length === 1 ? 'it' : 'them'} to another victory’s list.`, 'Project_VictoryThresholds');
    }
    // A box not offered on this game row (ColumnGroup.notForRows: World Leader's and Choose Host's
    // effects), set by hand: refused, with the group's reason.
    for (const g of [...(TABLE_FIELDS[info.table]?.groups ?? []), ...tweakExtraGroups(c.area)]) {
      if (!g.notForRows?.rows.includes(c.row.existing)) continue;
      for (const col of columnGroupColumns([g])) if (c.columns[col] !== undefined && c.columns[col] !== '') err(`${g.notForRows.why} Remove it.`, col);
    }
    // A renamed game congress name's blanks, and a Yea-or-Nay resolution's extra delegates for leaders, which only a vote
    // for a civilization reads (CvLeague, CvVotingClasses.cpp 5437-5462): rules of a change only.
    if (c.area === 'leagueName') {
      const words = changeText(c, 'name').trim();
      const w = words ? blanksWarning(words) : undefined;
      if (w) warn(w, textKey(changeTextColumn('leagueName', 'name')!));
    }
    // A game policy branch's traps (policy-branches.md B8-B19).
    if (c.area === 'policyBranch') {
      for (const check of policyBranchChecks(c, viewsOf(v))) (check.severity === 'error' ? err : warn)(check.message, check.field);
    }
    // Build times are work: a unit that can do this build and works slower than a Worker (a Great Person)
    // takes far longer (Units.WorkRate, Unit_Builds).
    if (c.area === 'build' && c.columns.Time !== undefined && c.columns.Time !== '' && Number(c.columns.Time) > 0) {
      const slow = slowBuildWarning(slowBuildersOf({ component: c, project: v.project, prefix: v.prefix }));
      if (slow) warn(slow, 'Time');
    }
  }
  // A row added from the dropdown but left without a value: block export
  // rather than emit `= ''`, which would blank out the column/rule.
  for (const [key, value] of Object.entries(c.columns)) {
    if (value === '') {
      const what = c.area === 'defines' ? `the rule “${ruleTitleByName(key)}” (Modders: ${key})` : `“${tweakColumnLabel(info, key)}” (Modders: ${key})`;
      err(`${what} was added but has no value. Type a value or remove it.`, boxOf(key));
    }
  }
  // New words for a text column the area does not offer: said with the item's other stray parts (validate/index.ts).
  // Child rows (the shape of each row is checked by validate/childRows.ts for every kind): only the
  // tables of this area are written, and a removed row the game's row does not have removes nothing.
  const allowed = new Set(info.childTables.map((t) => t.table));
  for (const [table, edit] of Object.entries(c.lists ?? {})) {
    if (!edit) continue;
    const spec = childTableSpec(table);
    if (!allowed.has(table)) {
      // Another mod's table that hangs on this row (validate/otherMods.ts).
      if (listOfOtherMod(v.project, c, table)) continue;
      // A hand edit, or rows of the area the change pointed at before: listed in the change editor with Remove (STRAY_LISTS_FIELD).
      v.issues.push({ severity: 'warning', componentId: c.id, field: STRAY_LISTS_FIELD, message: `${messageHead(c.name)}it holds settings ${withArticle(info.noun)} does not have (Modders: ${table}), left by a hand edit or another version of 5CAM; they are not written.` });
      continue;
    }
    if (!spec || !c.row.existing || !baseChildColumns(table)) continue;
    // What it keeps: the game's rows as this mod's earlier changes to the same row leave them.
    const kept = keptBaseRowsOf(spec, c.row.existing, { component: c, project: v.project, prefix: v.prefix });
    // Rows this mod's own improvements write for it: taking one of those away is said by validate/childRows.ts.
    const given = improvementRowsFor(table, c.row.existing, { project: v.project, prefix: v.prefix }).map((m) => m.row);
    for (const key of edit.removed ?? []) {
      if (![...kept, ...given].some((r) => sameChildKey(spec, r, key))) {
        warn(`${listWords(c, spec).label}: the game’s ${info.noun} has ${keyIsYield(key) ? `no ${describeChildKey(spec, key)} here` : `no “${describeChildKey(spec, key, ownNamesIn(viewsOf(v)))}” in this list`}, so there is nothing to remove.`, table);
      }
    }
  }
  // "Needs none first" is a promotion's (its emptied "Needs one of these first" list); no other area shows or writes it.
  if (c.ext.noPrereqOr && c.area !== 'promotion') {
    v.issues.push({ severity: 'warning', componentId: c.id, message: `${messageHead(c.name)}it says the ${info.noun} needs no promotion first, which only a promotion has; left by a hand edit or another version of 5CAM, it is not written.` });
  }
}
