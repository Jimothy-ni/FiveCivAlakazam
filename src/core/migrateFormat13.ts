/**
 * Project format 13 (formats 12 to 14 merged into one): what the loader does to a file of
 * format 12, or of formats 13 and 14 (format 14 is loaded as 13), so it reaches this format.
 * Every change it makes is said in `changed` (the opening notice), and the first save keeps the file as it was
 * (`project.5cam.json.format<N>`, main/projectFiles.ts).
 *
 * 1. "Tables first, Lua last": a civilization's effect during play that the game's own
 *    tables give becomes that table edit (core/gameplay.ts `TABLE_FORMS`), when its bonus is exactly what the table
 *    holds:
 *    - "Know a technology": its building, holding yields only, becomes the building every city gets free (the
 *      ability's Free building), its yields switched on by the technology (Building_TechEnhancedYieldChanges with
 *      EnhancedYieldTech). The same cities (CvPlayer::changeFreeBuildingCount, CvCity::init), the same yields.
 *    - "Reach population milestones" with Food, Production, Gold or Science only: yields per resident on that building
 *      (Building_YieldChangesPerPop, the yield × 100 ÷ residents per copy, when that is whole). The cap goes, and
 *      residents count one by one: said in the notice.
 *    - "Count worked or assigned improvements", one tile a copy: the ability's yields from worked improvements
 *      (Trait_ImprovementYieldChanges). The cap goes; idle and pillaged tiles never count: said.
 *    - "Move a combat unit onto team land" with a promotion that only adds combat strength: that strength in your
 *      lands (FriendlyLandsModifier), started with by every combat type (Trait_FreePromotionUnitCombats). Open-borders
 *      land counts too: said.
 *    A rule whose bonus holds more than the table can is kept: it still runs as a script, and validation says why.
 *    A change to a game civilization keeps its rules (its ability is another row).
 * 2. The Great Person rule goes: 5CAM no longer offers it. It waited for GreatPersonExpended, which the 2014 source never
 *    sends (CvPlayer.cpp 12783, DoGreatPersonExpended) and the installed game does (docs/reference/game-code/installed-dll.md).
 *    Its settings are said in the notice.
 * 3. A conquest reward stored as its English words is stored by its id.
 * 4. Format 12's direct table edits (`pack.rows`) become changes where their area and box exist (a single row by its
 *    key, a number in its box's limits, no other edit of the same setting); the rest are said in the notice and left
 *    in the kept copy. Format 13 has no `rows`.
 * 5. "Every unit starts with a promotion" (`Trait_FreePromotions`) is never read by the game: the DLL has no query that
 *    names the table (CvTraitClasses.cpp loads only Trait_FreePromotionUnitCombats, 1020-1042, and CvUnit::init gives a
 *    trait's promotions only by the unit's combat type, CvUnit.cpp 483-495), so it did nothing. Its promotions become
 *    "Units of a type start with a promotion" for every unit type of the game and of this mod, the one route that
 *    works; units without a type (Workers, Settlers, Great People) get none, which is said. Run on every load, as
 *    a file of format 13 may hold the old list.
 */

import { componentTypeName, normalizeTypePrefix } from './ids';
import { PER_RESIDENT_YIELDS, ruleType, yieldsOnly } from './gameplay';
import { DB_PROMOTIONS, DB_UNIT_COMBATS } from './schema/civ5db.generated';
import { TECHNOLOGIES } from './schema/civ5data';
import { columnBoxLimits, columnLabel, columnWords } from './schema/tableFields';
import { autoTweakName, TWEAK_TARGETS, tweakRowLabel } from './schema/tweaks';
import { newTweak } from './factory';
import { referencesTo } from './referenceList';
import type { LegacyTableEdit } from './packFiles';
import { basedOn, isNew, isTweak, type ChildRow, type ChildRowsEdit, type CivilizationComponent, type Columns, type ModComponent, type ModProject } from './types';
import { quotedName } from './format';

type Rule = Record<string, unknown> & { id: string; kind: string };

const CAPTURE_IDS: Record<string, string> = { Faith: 'faith', Gold: 'gold', Culture: 'culture', 'Great General points': 'greatGeneral' };

function addRows(c: ModComponent, table: string, rows: ChildRow[]): void {
  const edit = c.lists?.[table] ?? {};
  c.lists = { ...c.lists, [table]: { ...edit, added: [...(edit.added ?? []), ...rows] } };
}

/** Steps 1 to 3 above. */
export function effectsAsTables(project: ModProject, changed: string[]): ModProject {
  if (!project.components.some((c) => c.area === 'civilization' && c.ext.gameplayRules)) return project;
  const p = structuredClone(project);
  const prefix = normalizeTypePrefix(p.properties.typePrefix);
  const used = (id: string) =>
    p.components.flatMap((c) => (c.area === 'civilization' ? ((c.ext.gameplayRules ?? []) as Rule[]) : [])).filter((r) => Object.values(r).flat().some((v) => v === id || v === `project:${id}`)).length;
  /** Whether anything but this civilization's effects and its ability's free building names the bonus: changing it would change that too. */
  const shared = (bonus: ModComponent, civ: CivilizationComponent) => {
    const { gameplayRules: _rules, ...ext } = civ.ext;
    void _rules;
    const { FreeBuilding: _free, ...columns } = ext.ability.columns;
    void _free;
    const bare: CivilizationComponent = { ...civ, ext: { ...ext, ability: { ...ext.ability, columns } } };
    return referencesTo({ ...p, components: p.components.map((c) => (c === civ ? bare : c)) }, bonus).length > 0;
  };
  for (const civ of p.components) {
    if (civ.area !== 'civilization' || !civ.ext.gameplayRules) continue;
    const kept: Rule[] = [];
    for (const rule of civ.ext.gameplayRules as Rule[]) {
      if (rule.kind === 'expenditure') {
        const amounts = Array.isArray(rule.amounts) ? rule.amounts.join(', ') : 'unknown';
        changed.push(`${quotedName(civ.name)}: its Great Person effect (faith and culture by era: ${amounts}) was removed: 5CAM no longer offers one.`);
        continue;
      }
      if (rule.kind === 'capture' && typeof rule.captureReward === 'string' && CAPTURE_IDS[rule.captureReward]) {
        kept.push({ ...rule, captureReward: CAPTURE_IDS[rule.captureReward] });
        continue;
      }
      if (!isNew(civ, 'civilization')) {
        kept.push(rule);
        continue;
      }
      const bonus = p.components.find((c) => c.id === rule.target);
      const rows = yieldsOnly(bonus);
      const type = bonus && componentTypeName(bonus.area === 'promotion' ? 'promotion' : 'building', bonus, prefix);
      const free = civ.ext.ability.columns.FreeBuilding;
      const carrierFree = !free || free === type;
      const alone = typeof rule.target === 'string' && used(rule.target) === 1;
      const own = alone && !!bonus && !shared(bonus, civ);
      const asCarrier = (lists: ModComponent['lists'], columns: Columns = {}) => {
        bonus!.lists = lists;
        bonus!.columns = { ...bonus!.columns, ...columns };
        civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: type! };
      };
      if (rule.kind === 'technology' && rows && carrierFree && own && typeof rule.tech === 'string') {
        asCarrier({ Building_TechEnhancedYieldChanges: { added: rows } }, { EnhancedYieldTech: rule.tech });
        const tech = TECHNOLOGIES.find((t) => t.type === rule.tech)?.label ?? rule.tech;
        changed.push(`${quotedName(civ.name)}: its effect “Know a technology” now works without a script: every city gets ${quotedName(bonus!.name)} free (Unique ability, Free building in every city), and its yields start with ${tech}. Nothing else changes.`);
        continue;
      }
      const step = Number(rule.step);
      if (rule.kind === 'population' && rows && carrierFree && own && rows.every((r) => PER_RESIDENT_YIELDS.includes(String(r.YieldType)) && (Number(r.Yield) * 100) % step === 0)) {
        asCarrier({ Building_YieldChangesPerPop: { added: rows.map((r) => ({ YieldType: r.YieldType!, Yield: (Number(r.Yield) * 100) / step })) } });
        changed.push(
          `${quotedName(civ.name)}: its effect “Reach population milestones” now works without a script: every city gets ${quotedName(bonus!.name)} free (Unique ability, Free building in every city), and it gives yields for each citizen. There is no upper limit any more (it was ${String(rule.cap)}), and part of a group counts too: 1 for every ${step} citizens is now ${(1 / step).toFixed(2)} for each citizen.`
        );
        continue;
      }
      if (rule.kind === 'worked' && rows && alone && (rule.tilesPerCopy ?? 1) === 1) {
        const improvements = [rule.improvement, ...((rule.extraImprovements as string[] | undefined) ?? [])].map((ref) => ruleType(p, String(ref), 'improvement'));
        const have = civ.lists?.Trait_ImprovementYieldChanges?.added ?? [];
        const add = improvements.flatMap((ImprovementType) => rows.map((r) => ({ ImprovementType, YieldType: r.YieldType!, Yield: r.Yield! })));
        if (improvements.every(Boolean) && !add.some((a) => have.some((h) => h.ImprovementType === a.ImprovementType && h.YieldType === a.YieldType))) {
          addRows(civ, 'Trait_ImprovementYieldChanges', add);
          changed.push(
            `${quotedName(civ.name)}: its effect “Count worked or assigned improvements” now works without a script: each worked tile with the improvement gives the yields of ${quotedName(bonus!.name)} (Unique ability, Worked improvements give more). Only worked tiles count, with no upper limit any more (it was ${String(rule.cap)}).${rule.assigned ? ' Tiles with no citizen on them no longer count.' : ''}${rule.includePillaged ? ' Pillaged tiles no longer count.' : ''}${own ? ` ${quotedName(bonus!.name)} is no longer used; you can delete it.` : ''}`
          );
          continue;
        }
      }
      if (rule.kind === 'territory' && bonus && isNew(bonus, 'promotion') && own) {
        const set = Object.entries(bonus.columns).filter(([, v]) => v !== null && v !== undefined);
        const strength = Number(bonus.columns.CombatPercent);
        const onlyStrength = set.every(([k]) => k === 'CombatPercent' || k === 'CannotBeChosen') && Number.isInteger(strength) && strength > 0;
        const noLists = !Object.values(bonus.lists ?? {}).some((e) => e?.added?.length || e?.removed?.length || e?.replaced?.length);
        const have = civ.lists?.Trait_FreePromotionUnitCombats?.added ?? [];
        if (onlyStrength && noLists && !have.some((r) => r.PromotionType === type)) {
          bonus.columns = { FriendlyLandsModifier: strength, CannotBeChosen: true };
          addRows(civ, 'Trait_FreePromotionUnitCombats', DB_UNIT_COMBATS.map((u) => ({ PromotionType: type!, UnitCombatType: u.type })));
          changed.push(
            `${quotedName(civ.name)}: its effect “Move a combat unit onto team land” now works without a script: ${quotedName(bonus.name)} gives +${strength}% in your lands, and every combat unit starts with it (Unique ability, Units of a type start with a promotion). It also counts in lands whose borders are open to you, and it goes by where the fight happens.`
          );
          continue;
        }
      }
      kept.push(rule);
    }
    if (kept.length) civ.ext.gameplayRules = kept as never;
    else delete civ.ext.gameplayRules;
  }
  return p;
}

/**
 * A direct table edit of format 12 as a change, when it is exactly one: a single row by its key in a change area that
 * offers the column, a whole number in its box's limits, and no other edit of the project or of the legacy rows that
 * sets the same thing. Otherwise why not, in words.
 */
function asChange(project: ModProject, row: LegacyTableEdit, others: LegacyTableEdit[]): { edit: (p: ModProject) => ModProject; name: string } | { why: string } {
  const { table, match, values, remove } = row;
  if (remove) return { why: 'it takes something out of the game, which a change cannot do' };
  if (!match || Object.keys(match).length !== 1 || !Object.keys(values).length) return { why: 'it is not about one single thing of the game' };
  const area = TWEAK_TARGETS.find((a) => a.table === table && a.types.has(match[a.keyColumn] ?? ''));
  if (!area || area.target === 'defines' || area.target === 'movementRate') return { why: '5CAM has no change for that part of the game' };
  const key = match[area.keyColumn]!;
  const conflict = others.some((o) => o.table === table && o.match && (!Object.hasOwn(o.match, area.keyColumn) || o.match[area.keyColumn] === key) && (o.remove || Object.keys(values).some((n) => Object.hasOwn(o.values, n))));
  if (conflict) return { why: 'another earlier edit sets the same thing' };
  const edits = project.components.filter(isTweak).filter((c) => c.area === area.target && c.row.existing === key);
  if (edits.length > 1) return { why: 'more than one change in Your mod is about the same thing' };
  const prior = edits[0];
  const columns: Columns = { ...prior?.columns };
  for (const [name, value] of Object.entries(values)) {
    const words = columnWords(table, name);
    if (!area.columns.includes(name) || area.hidden.some((h) => h.column === name)) return { why: `the change it would become has no box for “${columnLabel(table, name)}”` };
    if (words?.box !== 'number' || 'scale' in words.spec || 'inverse' in words.spec || Object.hasOwn(columns, name) || !value || !/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
      return { why: `“${columnLabel(table, name)}” is not a whole number, or a change in Your mod already sets it` };
    }
    const { min, max } = columnBoxLimits(table, name);
    if ((min !== undefined && Number(value) < min) || (max !== undefined && Number(value) > max)) return { why: `“${columnLabel(table, name)}” is a number its box does not take` };
    columns[name] = Number(value);
  }
  // The earlier editor applied its edits after items were copied from the row; a change comes before them.
  if (project.components.some((c) => basedOn(c) === key)) return { why: `a part of your mod is based on ${tweakRowLabel(area.target, key)}, and a change would now reach it too` };
  return {
    name: prior?.name || autoTweakName(area.target, key),
    edit: (p) => ({
      ...p,
      components: prior
        ? p.components.map((c) => (c.id === prior.id ? ({ ...c, columns } as ModComponent) : c))
        : [...p.components, { ...newTweak(autoTweakName(area.target, key)), area: area.target, row: { existing: key }, columns }],
    }),
  };
}

/** Step 4 above. */
export function legacyRowsAsChanges(project: ModProject & { pack?: { rows?: LegacyTableEdit[] } }, changed: string[]): ModProject {
  const rows = project.pack?.rows;
  if (!project.pack || rows === undefined) return project;
  let p: ModProject = { ...project, pack: { files: project.pack.files } };
  rows.forEach((row, i) => {
    const said = `${row.table} ${JSON.stringify(row.match ?? {})} → ${JSON.stringify(row.values)}`;
    const made = asChange(p, row, rows.filter((_, j) => j !== i));
    if ('edit' in made) {
      p = made.edit(p);
      changed.push(`An earlier edit of the game’s lists is now ${quotedName(made.name)} in Your mod (Modders: ${said}).`);
    } else {
      changed.push(`An earlier edit of the game’s lists was left out: ${made.why} (Modders: ${said}). The file as it was before the upgrade is kept beside the project and still has it. If you need it, make it again as a change.`);
    }
  });
  return p;
}

/**
 * Step 5 above: a unique ability's `Trait_FreePromotions` (on a new civilization or a change to a game one) as
 * `Trait_FreePromotionUnitCombats` rows, one per unit type and promotion, keeping any pair already there. The game has
 * no row of the old table, so a change's removals there removed nothing and go with it.
 */
export function freePromotionsByUnitType(project: ModProject, changed: string[]): ModProject {
  if (!project.components.some((c) => c.lists?.Trait_FreePromotions)) return project;
  const p = structuredClone(project);
  const prefix = normalizeTypePrefix(p.properties.typePrefix);
  const ownTypes = p.components.filter((c) => isNew(c, 'unitCombat')).map((c) => componentTypeName('unitCombat', c, prefix));
  const unitTypes = [...DB_UNIT_COMBATS.map((u) => u.type), ...ownTypes];
  const promotionName = (type: string) =>
    p.components.find((c) => isNew(c, 'promotion') && componentTypeName('promotion', c, prefix) === type)?.name.trim() ||
    DB_PROMOTIONS.find((d) => d.type === type)?.label ||
    type;
  for (const c of p.components) {
    const edit = c.lists?.Trait_FreePromotions;
    if (!edit) continue;
    const lists = { ...c.lists };
    delete lists.Trait_FreePromotions;
    c.lists = lists;
    const promotions = [...new Set((edit.added ?? []).map((r) => String(r.PromotionType ?? '')).filter(Boolean))];
    if (!promotions.length) {
      if (edit.added?.length) changed.push(`${quotedName(c.name)}: an empty entry of “Every unit starts with a promotion”, a list the game never reads, was removed.`);
      continue;
    }
    const have = c.lists.Trait_FreePromotionUnitCombats?.added ?? [];
    const add = promotions.flatMap((PromotionType) => unitTypes.map((UnitCombatType) => ({ UnitCombatType, PromotionType })))
      .filter((r) => !have.some((h) => h.UnitCombatType === r.UnitCombatType && h.PromotionType === r.PromotionType));
    addRows(c, 'Trait_FreePromotionUnitCombats', add);
    // A format-7 ability's free promotions asked for their promotions' files first (`orderFirst`, which keeps the IDs
    // a saved game holds); the rows that replace them ask the same.
    for (const flag of ['orderFirst', 'noOrder'] as const) {
      const asked = new Set((edit[flag] ?? []).map((k) => String(k.PromotionType ?? '')));
      const keys = add.filter((r) => asked.has(r.PromotionType));
      const target: ChildRowsEdit = c.lists.Trait_FreePromotionUnitCombats ?? {};
      if (keys.length) c.lists = { ...c.lists, Trait_FreePromotionUnitCombats: { ...target, [flag]: [...(target[flag] ?? []), ...keys] } };
    }
    changed.push(
      `${quotedName(c.name)}: “Every unit starts with a promotion” (${promotions.map(promotionName).join(', ')}) did nothing: the game never reads that list. ` +
        `It is now “Units of a type start with a promotion” for every combat type (Unique ability), which the game gives to every unit that fights; ` +
        `Workers, Settlers, Great People and other units without a type get none.`
    );
  }
  return p;
}
