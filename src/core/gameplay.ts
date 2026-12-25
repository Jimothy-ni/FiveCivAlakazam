/**
 * A civilization's effects during play (docs/gameplay-rules.md). The rule: "Tables first, Lua last."
 *
 * - An effect the game's own tables give is a table edit of the item's own fields and lists ({@link TABLE_FORMS}): the
 *   ability's lists, or a building every city gets free (Traits.FreeBuilding) holding the yields. It is stored as those
 *   rows, never as a rule.
 * - An effect no table gives is a script rule ({@link SCRIPT_KINDS}, stored in `ext.gameplayRules`), said in beginner
 *   words as an effect that "runs as a small script while the game plays"; why each has no table form is in
 *   ruleWords.ts and docs/gameplay-rules.md (with the game's code cited).
 * - Three kinds made before "Tables first" ({@link KEPT_KINDS}) load and still run when their bonus could not become a
 *   table edit exactly; none can be added.
 *
 * Every input of a script rule is data ({@link RULE_INPUTS}): the editor draws it, validation checks it, the preview
 * says it and the settings index (settings.ts) lists it from here, keyed `ext.gameplayRules.<kind>.<input>`.
 * Rules use project ids, never user-entered script. A rule id is permanent across renames and reordering.
 */
import { describeTrade, validTradeOptions, type TradeRule, type ConnectionRule } from './tradeRules';
import { deposits, describePlacement, describeWorked, validWorkedOptions, workedTypes, type PlacementRule, type WorkedRule } from './tileRules';
import { civilianChoices, describeGrant, grantPromotions, isUnitGrantData, newUnitGrant, personChoices, type UnitGrant } from './unitGrant';
import { gameRowView, itemView, type ItemViewContext } from './itemView';
import { componentTypeName, normalizeTypePrefix, newLocalId } from './ids';
import { routesOf } from './buildingRoutes';
import { childTableSpec } from './schema/childTables';
import { columnLabel } from './schema/tableFields';
import { tweakTargetInfo } from './schema/tweaks';
import { isNew, isTweak, type BuildingComponent, type ChildRow, type TweakComponent, type CivilizationComponent, type ModComponent, type ModProject } from './types';
import { DB_CIVILIZATIONS, DB_IMPROVEMENTS, DB_RESOURCES } from './schema/civ5db.generated';
import { describePolicyEffect, socialBranches, startingPolicies, type PolicyEffect } from './policyRules';
import { TECHNOLOGIES } from './schema/civ5data';
import { BASE_CHILD } from './schema/baseRows.generated';
import { hasScatter } from './resourceScatter';
import { plural, withArticle, quotedName } from './format';
import { KEPT_WORDS, OPTION_WORDS, SCRIPT_WORDS, SCRIPT_WORDS_BY_KIND, TABLE_FORM_WORDS, type TableForm } from './schema/ruleWords';

/** Stable ids; their words are OPTION_WORDS.captureReward. Format 13 and before stored the English words (migrate.ts). */
type CaptureReward = 'faith' | 'gold' | 'culture' | 'greatGeneral';

/** The effects that run as a script, in the order "Add an effect" offers them. */
export const SCRIPT_KINDS = [
  'capture', 'timedCapture', 'founding', 'branch', 'startPolicy', 'policy', 'population', 'resources', 'placement',
  'trade', 'connection', 'treasury', 'unitGrant', 'contact', 'plot',
] as const;
export type ScriptKind = (typeof SCRIPT_KINDS)[number];
/** Kinds made before "Tables first", kept only where they could not become a table edit exactly. */
export const KEPT_KINDS = ['technology', 'worked', 'territory'] as const;
type KeptKind = (typeof KEPT_KINDS)[number];
export type Recipe = ScriptKind | KeptKind;

export type GameplayRule = { id: string } & (
  | UnitGrant
  | { kind: 'founding' | 'territory'; target: string }
  | { kind: 'capture'; captureReward: CaptureReward; captureValue: number }
  | { kind: 'timedCapture'; target: string; captureDestination: 'capital' | 'captured'; captureTurns: number }
  | { kind: 'technology'; target: string; tech: string }
  | { kind: 'population' | 'treasury'; target: string; step: number; cap: number }
  | { kind: 'resources'; target: string; resources: string[]; threshold: number }
  | WorkedRule | PlacementRule
  | TradeRule | ConnectionRule
  | PolicyEffect
  | { kind: 'policy'; source: 'culture' | 'fixed'; amount: number; scope: 'all' | 'capital' }
  | { kind: 'contact'; amount: number }
  | { kind: 'plot'; improvement: string; railroad: boolean; amount: number }
);

/** The label of a rule's kind, from the one word source. */
export function ruleLabel(kind: string): string {
  return SCRIPT_WORDS_BY_KIND[kind]?.label ?? KEPT_WORDS[kind]?.label ?? kind;
}

export function newRule(kind: ScriptKind): GameplayRule {
  const id = newLocalId();
  switch (kind) {
    case 'capture': return { id, kind, captureReward: 'faith', captureValue: 200 };
    case 'timedCapture': return { id, kind, target: '', captureDestination: 'captured', captureTurns: 10 };
    case 'population': return { id, kind, target: '', step: 15, cap: 5 };
    case 'treasury': return { id, kind, target: '', step: 100, cap: 50 };
    case 'resources': return { id, kind, target: '', threshold: 3, resources: ['RESOURCE_HORSE', 'RESOURCE_DEER', 'RESOURCE_SHEEP', 'RESOURCE_COW', 'RESOURCE_COAL'] };
    case 'placement': return { id, kind, deposit: 'RESOURCE_WHEAT', triggerTile: 'founding', chancePercent: 10, quantity: 1 };
    case 'connection': return { id, kind, target: '', connectionMode: 'city', excludeBlockaded: true };
    case 'trade': return { id, kind, target: '', scope: 'city', cap: 5 };
    case 'branch': return { id, kind, milestone: 'open', branchType: 'any', branchReward: 'culture', branchCulture: 25 };
    case 'startPolicy': return { id, kind, policyRef: 'POLICY_ARISTOCRACY' };
    case 'policy': return { id, kind, source: 'culture', amount: 10, scope: 'all' };
    case 'contact': return { id, kind, amount: 10 };
    case 'plot': return { id, kind, improvement: 'IMPROVEMENT_FARM', railroad: true, amount: 10 };
    case 'unitGrant': return { id, ...newUnitGrant() };
    case 'founding': return { id, kind, target: '' };
  }
}

const text = (x: unknown) => typeof x === 'string';
const numeric = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
/** The shape a stored rule must have to load (a hand edit that breaks it is refused, migrate.ts). Values are checked by validation. */
export function isGameplayRule(value: unknown): value is GameplayRule {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(r.id)) return false;
  switch (r.kind) {
    case 'capture': return text(r.captureReward) && numeric(r.captureValue);
    case 'timedCapture': return text(r.target) && numeric(r.captureTurns) && text(r.captureDestination);
    case 'technology': return text(r.target) && text(r.tech);
    case 'population': case 'treasury': return text(r.target) && numeric(r.step) && numeric(r.cap);
    case 'resources': return text(r.target) && numeric(r.threshold) && Array.isArray(r.resources) && r.resources.every(text);
    case 'placement': return text(r.deposit) && numeric(r.chancePercent) && numeric(r.quantity) && text(r.triggerTile);
    case 'worked': return validWorkedOptions(r) && text(r.target) && text(r.improvement) && numeric(r.cap);
    case 'connection': return text(r.target) && (
      (r.connectionMode === 'city' && typeof r.excludeBlockaded === 'boolean') ||
      (r.connectionMode === 'income' && numeric(r.incomePercent) && numeric(r.cap)));
    case 'trade': return validTradeOptions(r) && text(r.target) && text(r.scope) && numeric(r.cap);
    case 'branch': return text(r.branchType) && numeric(r.branchCulture) && text(r.milestone) && text(r.branchReward);
    case 'startPolicy': return text(r.policyRef);
    case 'policy': return numeric(r.amount) && text(r.source) && text(r.scope);
    case 'contact': return numeric(r.amount);
    case 'plot': return text(r.improvement) && numeric(r.amount) && typeof r.railroad === 'boolean';
    case 'territory': case 'founding': return text(r.target);
    case 'unitGrant': return isUnitGrantData(r);
    default: return false;
  }
}

/** The bonus items a rule may use: a promotion of this mod for a kept territory rule, else a building of this mod only given free. */
export function ruleTargets(project: ModProject, kind: Recipe) {
  return project.components.filter(c => kind === 'territory' ? isNew(c, 'promotion') :
    isNew(c, 'building') && c.ext.availability.mode === 'freeOnly');
}

function improvementChoices(project: ModProject) {
  return [...DB_IMPROVEMENTS.filter(x => !x.requiresPackage).map(x => ({ value: x.type, label: x.label })),
    ...project.components.filter(c => isNew(c, 'improvement')).map(c => ({ value: 'project:' + c.id, label: c.name + ' (this mod)' }))];
}

export function ruleType(project: ModProject, ref: string, kind: 'improvement' | 'building' | 'promotion') {
  const id = kind === 'improvement' ? ref.slice('project:'.length) : ref;
  if (kind === 'improvement' && !ref.startsWith('project:')) return ref;
  const item = project.components.find(c => c.id === id);
  return item ? componentTypeName(kind, item, normalizeTypePrefix(project.properties.typePrefix)) : '';
}

// ---------------------------------------------------------------- the inputs, as data

interface Option { value: string; label: string }
type AnyRule = Record<string, unknown> & { id: string; kind: string };

/**
 * One input of a script rule: where it is stored on the rule (`key`), what it takes, its choices and limits. `shown`:
 * whether it means anything for the rule as it is (an input that does not is drawn only while it holds a value other
 * than its start, so it can be put back). `apply`: what else changes with it (a resource choice resets the quantity).
 */
export interface RuleInput {
  key: string;
  kind: 'number' | 'choice' | 'flag' | 'pick' | 'target';
  min?: number;
  max?: number | ((r: AnyRule) => number);
  /** For a number or flag left out of an older file: the value it stands for. */
  start?: unknown;
  options?: (project: ModProject, r: AnyRule) => Option[];
  shown?: (r: AnyRule) => boolean;
  apply?: (r: AnyRule, value: unknown) => AnyRule;
}

const words = (input: string) => Object.entries(OPTION_WORDS[input] ?? {}).map(([value, label]) => ({ value, label }));
const choice = (key: string, apply?: RuleInput['apply'], only?: (o: Option, r: AnyRule) => boolean): RuleInput =>
  ({ key, kind: 'choice', options: (_p, r) => words(key).filter(o => !only || only(o, r)), ...(apply ? { apply } : {}) });
const number = (key: string, min: number, max: number | ((r: AnyRule) => number), more: Partial<RuleInput> = {}): RuleInput => ({ key, kind: 'number', min, max, ...more });
const target: RuleInput = { key: 'target', kind: 'target' };
const cap = number('cap', 1, 100);

export const RULE_INPUTS: Readonly<Record<ScriptKind, readonly RuleInput[]>> = {
  capture: [choice('captureReward'), number('captureValue', 1, 10000)],
  timedCapture: [target, choice('captureDestination'), number('captureTurns', 1, 1000)],
  founding: [target],
  branch: [
    choice('milestone'),
    { key: 'branchType', kind: 'choice', options: () => [{ value: 'any', label: 'Any social policy branch' }, ...socialBranches] },
    // Without Culture to give, the amount goes back to its start.
    choice('branchReward', (r, v) => ({ ...r, branchReward: v, ...(v === 'culture' ? {} : { branchCulture: 25 }) })),
    number('branchCulture', 1, 10000, { shown: r => r.branchReward === 'culture' }),
  ],
  startPolicy: [{ key: 'policyRef', kind: 'choice', options: p => startingPolicies(p).map(({ value, label }) => ({ value, label })) }],
  policy: [
    choice('source', (r, v) => ({ ...r, source: v, ...(v === 'fixed' ? {} : { amount: 10 }) })),
    number('amount', 1, 10000, { shown: r => r.source === 'fixed' }),
    choice('scope', undefined, o => o.value === 'all' || o.value === 'capital'),
  ],
  population: [target, number('step', 1, 10000), cap],
  resources: [
    target,
    { key: 'resources', kind: 'pick', options: () => DB_RESOURCES.map(x => ({ value: x.type, label: x.label })) },
    number('threshold', 2, 7),
  ],
  placement: [
    { key: 'deposit', kind: 'choice', options: () => deposits.map(({ value, label }) => ({ value, label })),
      apply: (r, v) => ({ ...r, deposit: v, quantity: 1, triggerTile: v === 'RESOURCE_COW' ? 'founding' : r.triggerTile }) },
    // A Pasture already needs a resource: Cattle are placed at founding only.
    choice('triggerTile', undefined, (o, r) => o.value === 'founding' || r.deposit !== 'RESOURCE_COW'),
    number('chancePercent', 1, 100),
    number('quantity', 1, r => (r.deposit === 'RESOURCE_URANIUM' ? 10 : 1), { shown: r => r.deposit === 'RESOURCE_URANIUM' }),
  ],
  trade: [
    target,
    { ...choice('direction'), start: 'outgoing' },
    { ...choice('partner'), start: 'foreign' },
    { ...choice('measure', (r, v) => { const out: AnyRule = { ...r, measure: v }; if (v !== 'gold') delete out.goldPerCopy; return out; }), start: 'cities' },
    choice('scope', undefined, o => o.value === 'city' || o.value === 'empire'),
    number('goldPerCopy', 1, 10000, { start: 1, shown: r => r.measure === 'gold' }),
    cap,
  ],
  connection: [
    target,
    choice('connectionMode', (r, v) => v === 'income'
      ? { id: r.id, kind: r.kind, target: r.target, connectionMode: 'income', incomePercent: 10, cap: 100 }
      : { id: r.id, kind: r.kind, target: r.target, connectionMode: 'city', excludeBlockaded: true }),
    { key: 'excludeBlockaded', kind: 'flag', shown: r => r.connectionMode === 'city' },
    number('incomePercent', 1, 100, { shown: r => r.connectionMode === 'income' }),
    { ...cap, shown: r => r.connectionMode === 'income' },
  ],
  treasury: [target, number('step', 1, 10000), cap],
  unitGrant: [
    { key: 'promotionId', kind: 'choice', options: p => grantPromotions(p).map(({ value, label }) => ({ value, label })) },
    {
      key: 'grantUnits',
      kind: 'pick',
      options: (_p, r) => [...civilianChoices, ...(r.allGreatPeople ? [] : personChoices)].map(u => ({ value: u.type, label: u.label })),
    },
    // Every Great Person already includes each one picked by name.
    { key: 'allGreatPeople', kind: 'flag', apply: (r, v) => ({ ...r, allGreatPeople: v, grantUnits: v ? (r.grantUnits as string[]).filter(t => !personChoices.some(u => u.type === t)) : r.grantUnits }) },
  ],
  contact: [number('amount', 1, 10000)],
  plot: [{ key: 'improvement', kind: 'choice', options: p => improvementChoices(p) }, { key: 'railroad', kind: 'flag' }, number('amount', 1, 10000)],
};

/** The words of an input (fieldLabels.ts gives them its key). */
export function inputWords(kind: string, key: string): { label: string; hint: string } {
  return SCRIPT_WORDS_BY_KIND[kind]?.inputs[key] ?? { label: key, hint: '' };
}

/** The key the editor gives an input's control, and validation and "Go to" name it by. */
export const inputField = (kind: string, key: string) => `ext.gameplayRules.${kind}.${key}`;

/** An input's value on a rule, its start where an older file left it out. */
export function inputValue(r: AnyRule | GameplayRule, input: RuleInput): unknown {
  const v = (r as AnyRule)[input.key];
  return v === undefined ? input.start : v;
}

/** The rule with an input set (and what goes with it). */
export function withInput<R extends GameplayRule>(r: R, input: RuleInput, value: unknown): R {
  return (input.apply ? input.apply(r as AnyRule, value) : { ...r, [input.key]: value }) as R;
}

/** Whether an input is drawn: it means something for the rule, or holds a value other than its start. */
export function inputShown(r: GameplayRule, input: RuleInput, start: GameplayRule): boolean {
  if (!input.shown || input.shown(r as AnyRule)) return true;
  const v = inputValue(r as AnyRule, input);
  return v !== undefined && JSON.stringify(v) !== JSON.stringify(inputValue(start as AnyRule, input));
}

const isScriptKind = (k: unknown): k is ScriptKind => (SCRIPT_KINDS as readonly unknown[]).includes(k);
export const isKeptKind = (k: unknown): k is KeptKind => (KEPT_KINDS as readonly unknown[]).includes(k);

/** The value of an input in words, for "What this mod does". */
function valueWords(project: ModProject, r: AnyRule, input: RuleInput): string {
  const v = inputValue(r, input);
  switch (input.kind) {
    case 'number': return typeof v === 'number' ? v.toLocaleString('en') : 'not a number';
    case 'flag': return v === true ? 'Yes' : v === false ? 'No' : 'not Yes or No';
    case 'target': {
      if (!v) return 'none chosen';
      return ruleTargets(project, r.kind as Recipe).find(t => t.id === v)?.name || 'a missing item';
    }
    case 'choice': return input.options!(project, r).find(o => o.value === v)?.label ?? 'not one of the choices';
    case 'pick': {
      if (!Array.isArray(v)) return 'not a list';
      const options = input.options!(project, r);
      return v.map(x => options.find(o => o.value === x)?.label ?? 'not one of the choices').join(', ') || 'none';
    }
  }
}

/** A rule's settings in words, each led by its label ("Production granted: 12"), as the preview says them. */
export function settingsWords(project: ModProject, r: GameplayRule): string {
  if (!isScriptKind(r.kind)) return '';
  const start = newRule(r.kind);
  return RULE_INPUTS[r.kind].filter(i => inputShown(r, i, start)).map(i => `${inputWords(r.kind, i.key).label}: ${valueWords(project, r as AnyRule, i)}`).join('; ');
}

export function describeRule(project: ModProject, r: GameplayRule): string {
  const chosen = 'target' in r ? ruleTargets(project, r.kind).find(c => c.id === r.target)?.name : undefined;
  const name = chosen || (r.kind === 'territory' ? 'a promotion' : 'a bonus building');
  // How many of it: "one Granary for every 15 residents".
  const one = `one ${chosen || 'bonus building'}`;
  const improvement = 'improvement' in r ? improvementChoices(project).find(x => x.value === r.improvement)?.label || 'missing improvement' : '';
  switch (r.kind) {
    case 'capture': return `Gain ${r.captureValue} ${OPTION_WORDS.captureReward![r.captureReward] ?? 'of the reward'} on each conquest, including recapture. Peaceful transfers pay nothing.`;
    case 'timedCapture': return `Each city you conquer, or conquer back, gives ${r.captureDestination === 'capital' ? 'your capital' : 'that city'} ${name} for ${plural(r.captureTurns, 'turn', 'turns')}, counting the turn you take it. ${r.captureDestination === 'capital' ? 'If your capital moves, the bonus moves with it. Another conquest starts the count again; it does not add a second one.' : 'Each city counts its own turns, and losing the city ends its bonus. Conquering it again starts the count again; it does not add a second one.'}`;
    case 'founding': return `When you found a city other than your capital, it gets ${name} if none of your cities has one. If you lose that city, the next one you found gets it.`;
    case 'branch': case 'startPolicy': return describePolicyEffect(project, r);
    case 'policy': {
      const production = r.source === 'culture' ? 'as much production as your empire makes culture in a turn' : `${r.amount} Production`;
      return `Each time you adopt a policy, ${r.scope === 'all' ? `each city that is building something gets ${production}` : `your capital gets ${production} if it is building something`}.`;
    }
    case 'technology': return `Every city you own has ${one} once you know ${TECHNOLOGIES.find(t => t.type === r.tech)?.label ?? 'the technology you choose'}.`;
    case 'population': return `Each city gets ${one} for every ${r.step === 1 ? 'citizen' : `${r.step} citizens`}, up to ${r.cap}.`;
    case 'treasury': return `During a golden age, your capital gets ${one} for every ${r.step === 1 ? 'gold' : `${r.step} Gold`} you have, up to ${r.cap}. They go when the golden age ends.`;
    case 'resources': return `Each city gets ${one} if a resource you chose is on its own tile or a tile beside it, even on land nobody owns, once you can see it. With ${r.threshold} or more such tiles it gets two.`;
    case 'worked': return describeWorked(r, one, improvementChoices(project));
    case 'placement': return describePlacement(r);
    case 'trade': case 'connection': return describeTrade(r, one);
    case 'unitGrant': return describeGrant(project, r);
    case 'territory': return `Your combat units have ${name} while they are on your own land or a teammate’s, and lose it when they leave.`;
    case 'contact': return `At the start of your turn, gain ${r.amount} influence with each city-state you have met and are at peace with, once for each city-state.`;
    case 'plot': return `When ${withArticle(improvement)} on land you own is finished${r.railroad ? ' and the tile has a railroad that is not pillaged' : ''}, gain ${r.amount} Culture, once for each tile.`;
  }
}

// ---------------------------------------------------------------- the table forms

/** Yields the game's per-resident table adds to a city (CvCity::getYieldRateTimes100); Culture and Faith totals never read it (CvCity.cpp 7525, 7635). */
export const PER_RESIDENT_YIELDS: readonly string[] = ['YIELD_FOOD', 'YIELD_PRODUCTION', 'YIELD_GOLD', 'YIELD_SCIENCE'];

/**
 * The effects the game's tables give, offered first. `where`: the field it edits, on the ability (`list` of the
 * civilization's ability, or a column of it) or on the building every city gets free (`carrier`: its list or column).
 */
export const TABLE_FORMS: readonly { id: TableForm; where: { on: 'ability' | 'carrier'; field: string } }[] = [
  { id: 'perResident', where: { on: 'carrier', field: 'Building_YieldChangesPerPop' } },
  { id: 'withTechnology', where: { on: 'carrier', field: 'Building_TechEnhancedYieldChanges' } },
  { id: 'workedImprovement', where: { on: 'ability', field: 'Trait_ImprovementYieldChanges' } },
  { id: 'tradePartner', where: { on: 'ability', field: 'Trait_YieldChangesPerTradePartner' } },
  { id: 'friendlyLand', where: { on: 'ability', field: 'Trait_FreePromotionUnitCombats' } },
];
export const tableFormWords = (id: TableForm) => TABLE_FORM_WORDS[id];

/**
 * A building of this mod that holds yields and nothing else: only given free, with none of its base's effects, its
 * own rows only Building_YieldChanges added, and no column of its own beyond a bonus building's start (no upkeep, no
 * free start era). Its rows, or undefined. Such a building's yields can move into a table form exactly.
 */
export function yieldsOnly(c: ModComponent | undefined): ChildRow[] | undefined {
  if (!c || !isNew(c, 'building') || c.ext.availability.mode !== 'freeOnly' || !c.row.noCopiedEffects) return undefined;
  const lists = Object.entries(c.lists ?? {}).filter(([, e]) => e && (e.added?.length || e.removed?.length || e.replaced?.length));
  if (lists.some(([t, e]) => t !== 'Building_YieldChanges' || e!.removed?.length || e!.replaced?.length)) return undefined;
  const allowed = new Set(['GoldMaintenance', 'FreeStartEra']);
  if (Object.entries(c.columns).some(([k, v]) => !allowed.has(k) && v !== null && v !== undefined)) return undefined;
  if (Number(c.columns.GoldMaintenance ?? 0) !== 0) return undefined;
  const rows = c.lists?.Building_YieldChanges?.added ?? [];
  return rows.length && rows.every(r => typeof r.YieldType === 'string' && Number.isInteger(r.Yield)) ? rows : undefined;
}

// ---------------------------------------------------------------- validation

interface RuleProblem { severity: 'error' | 'warning'; field: string; row: number; message: string }

/** The civilizations of a project that have script rules (stored, even if empty or damaged). */
type RuleOwner = CivilizationComponent | (TweakComponent & { area: 'civilization' });
const owners = (project: ModProject) => project.components.filter((c): c is RuleOwner => c.area === 'civilization' && c.ext.gameplayRules !== undefined);

/**
 * The problems of one civilization's script rules, the whole project read for what they share (a bonus used twice,
 * a rule id twice). Run from the rule registry (validate/itemRules.ts) and before a script is written.
 */
export function scriptEffectProblems(project: ModProject, c: ModComponent, views: ItemViewContext): RuleProblem[] {
  if (c.area !== 'civilization' || c.ext.gameplayRules === undefined) return [];
  const out: RuleProblem[] = [];
  const at = (row: number, field: string, message: string, severity: 'error' | 'warning' = 'error') => out.push({ severity, field, row, message });
  const rules = c.ext.gameplayRules;
  if (!Array.isArray(rules) || !rules.every(r => r && typeof r === 'object' && typeof (r as AnyRule).id === 'string' && (isScriptKind((r as AnyRule).kind) || isKeptKind((r as AnyRule).kind)))) {
    at(0, 'ext.gameplayRules', `${SCRIPT_WORDS.fold}: damaged data. Remove the effect and add it again.`);
    return out;
  }
  const all = owners(project);
  if (rules.length && isTweak(c)) {
    const type = c.row.existing;
    if (!tweakTargetInfo('civilization').types.has(type)) at(0, 'ext.gameplayRules', `${SCRIPT_WORDS.fold}: choose a civilization from the game.`);
    const first = all.find(o => isTweak(o) && o.row.existing === type && o.ext.gameplayRules?.length);
    if (first && first.id !== c.id) at(0, 'ext.gameplayRules', `${SCRIPT_WORDS.fold}: keep all effects for this civilization together in one change (${quotedName(first.name)}).`);
  }
  // Rules and bonuses of the civilizations before this one, so a clash is said once, on the later one.
  const earlier = all.slice(0, all.findIndex(o => o.id === c.id)).flatMap(o => (o.ext.gameplayRules ?? []) as AnyRule[]);
  const leader = isTweak(c) ? DB_CIVILIZATIONS.find(x => x.type === c.row.existing)?.leader : undefined;
  const scienceReward = isTweak(c)
    ? !!leader && gameRowView('leader', leader, views).rows('Leader_Traits').some(row =>
      typeof row.TraitType === 'string' && Number(gameRowView('trait', row.TraitType, views).get('TechBoostFromCapitalScienceBuildings')) === 1)
    : Number(c.ext.ability.columns.TechBoostFromCapitalScienceBuildings) === 1;
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  rules.forEach((rule, index) => {
    const r = rule as AnyRule & GameplayRule;
    const label = ruleLabel(r.kind);
    const said = (key: string, message: string, severity: 'error' | 'warning' = 'error') => at(index, inputField(r.kind, key), `${label}: ${message}`, severity);
    const before = [...earlier, ...(rules.slice(0, index) as AnyRule[])];
    if (before.some(o => o.id === r.id)) at(index, 'ext.gameplayRules', `${label}: two effects were saved as the same one. Remove this effect and add it again.`);
    if (isKeptKind(r.kind)) {
      at(index, 'ext.gameplayRules', `“${label}” was made with an older 5CAM. It still works, but it runs as a small script. To do without the script, remove it and choose “${TABLE_FORM_WORDS[KEPT_TABLE_FORM[r.kind]].label}” instead.`, 'warning');
      // What it still writes into its script is checked as when it could be made.
      const kept = (message: string) => at(index, 'ext.gameplayRules', `${label}: ${message}`);
      const whole = (n: unknown, min: number, max: number) => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
      if (!isGameplayRule(r)) kept('damaged data. Remove the effect.');
      else if (r.kind === 'technology' && !TECHNOLOGIES.some(t => t.type === r.tech)) kept('its technology is missing. Remove the effect.');
      else if (r.kind === 'worked') {
        const types = workedTypes(r);
        const choices = improvementChoices(project);
        if (types.some(t => !choices.some(x => x.value === t)) || new Set(types).size !== types.length) kept('an improvement it counts is missing or counted twice. Remove the effect.');
        if (!whole(r.tilesPerCopy ?? 1, 1, 36) || !whole(r.cap, 1, 100)) kept('its numbers are out of range. Remove the effect.');
      }
    } else {
      // Each input, from its data: a wrong value names its own box.
      for (const input of RULE_INPUTS[r.kind]) {
        const v = inputValue(r, input);
        // An input that means nothing for the rule as it is, and holds nothing, is not asked for.
        if (input.shown && !input.shown(r) && v === undefined) continue;
        const { label: box } = inputWords(r.kind, input.key);
        switch (input.kind) {
          case 'number': {
            const max = typeof input.max === 'function' ? input.max(r) : input.max!;
            if (typeof v !== 'number' || !Number.isInteger(v) || v < input.min! || v > max) said(input.key, `${box}: use a whole number from ${input.min!.toLocaleString('en')} to ${max.toLocaleString('en')}.`);
            break;
          }
          case 'flag':
            if (typeof v !== 'boolean') said(input.key, `${box}: choose Yes or No.`);
            break;
          case 'choice':
            if (!input.options!(project, r).some(o => o.value === v)) said(input.key, `${box}: choose one of the choices.`);
            break;
          case 'pick': {
            const options = input.options!(project, r);
            if (!Array.isArray(v) || v.some(x => !options.some(o => o.value === x)) || new Set(v).size !== v.length) said(input.key, `${box}: choose different items from the list.`);
            break;
          }
          case 'target':
            if (!ruleTargets(project, r.kind).some(t => t.id === v)) said(input.key, `${box}: choose a building of this mod that nobody can build (only given free).`);
            break;
        }
      }
      if (r.kind === 'resources' && Array.isArray(r.resources) && !r.resources.length) said('resources', `${inputWords('resources', 'resources').label}: choose at least one resource.`);
      if (r.kind === 'unitGrant' && Array.isArray(r.grantUnits) && !r.allGreatPeople && !r.grantUnits.length) said('grantUnits', `${inputWords('unitGrant', 'grantUnits').label}: choose at least one, or All Great People.`);
      if (r.kind === 'startPolicy' && rules.slice(0, index).some(o => o.kind === 'startPolicy' && o.policyRef === r.policyRef)) said('policyRef', 'this policy is already given at the start.');
      if (r.kind === 'unitGrant' && all.some(o => (o.ext.gameplayRules ?? []).some(t => t?.kind === 'territory' && r.promotionId === 'project:' + t.target))) {
        said('promotionId', `the effect “${KEPT_WORDS.territory!.label}” takes that promotion away again. Choose another promotion.`);
      }
    }
    if ('target' in r && typeof r.target === 'string') {
      const t = project.components.find(x => x.id === r.target && ruleTargets(project, r.kind).includes(x));
      if (isKeptKind(r.kind) && !t) at(index, 'ext.gameplayRules', `${label}: its bonus is missing. Remove the effect.`);
      if (t) bonusProblems(project, views, r, t, scienceReward, before, prefix, (m, severity) => at(index, isKeptKind(r.kind) ? 'ext.gameplayRules' : inputField(r.kind, 'target'), `${label}: ${m}`, severity));
    }
    if (r.kind === 'population' && !isTweak(c)) {
      const rows = yieldsOnly(project.components.find(x => x.id === r.target));
      if (rows?.every(row => PER_RESIDENT_YIELDS.includes(String(row.YieldType)))) {
        said('target', `the game’s own table can give these yields per citizen, with no script: choose “${TABLE_FORM_WORDS.perResident.label}” instead.`, 'warning');
      }
    }
  });
  return out;
}

const KEPT_TABLE_FORM: Record<KeptKind, TableForm> = { technology: 'withTechnology', worked: 'workedImprovement', territory: 'friendlyLand' };

/** What a rule's bonus item must not do: be shared, be granted another way, or replay a one-time effect. */
function bonusProblems(project: ModProject, views: ItemViewContext, r: GameplayRule, target: ModComponent, scienceReward: boolean, before: AnyRule[],
  prefix: string, problem: (message: string, severity?: 'error' | 'warning') => void) {
  if (!('target' in r)) return;
  if (before.some(o => o.target === r.target)) problem('use a separate bonus for each effect.');
  const promo = r.kind === 'territory';
  const type = componentTypeName(promo ? 'promotion' : 'building', target, prefix);
  if (promo) {
    const permanent = project.components.some(x => {
      const view = itemView(x, views);
      if (x.area === 'building' && (view.get('FreePromotion') === type || view.get('TrainedFreePromotion') === type)) return true;
      return ['Trait_FreePromotionUnitCombats', 'Unit_FreePromotions', 'Policy_FreePromotions'].some(table => view.rows(table).some(row => row.PromotionType === type));
    });
    if (permanent) problem('a unit, building, policy or ability also gives that promotion for good, so the two clash. Take it away there, or remove this effect.');
  } else if (r.kind !== 'founding') {
    // Repeated changes to real building counts can replay completion rewards.
    const view = itemView(target, views);
    const replay = ['FreeBuilding', 'FreeBuildingThisCity', 'FreeTechs', 'FreePolicies', 'FreeGreatPeople', 'FreeGreatWork',
      'Gold', 'GlobalPopulationChange', 'MinorFriendshipChange', 'InstantSpyRankChange', 'GoldenAge', 'Capital', 'ExtraSpies', 'SpyRankChange', 'InstantMilitaryIncrease', 'MedianTechPercentChange']
      .find(column => !!view.get(column) && view.get(column) !== '0');
    const science = ['Building_YieldChanges', 'Building_YieldChangesPerPop', 'Building_YieldChangesPerReligion', 'Building_TechEnhancedYieldChanges', 'Building_YieldModifiers'];
    if (scienceReward && science.some(table => view.rows(table).some(row => row.YieldType === 'YIELD_SCIENCE' && Number(row.Yield) > 0))) {
      problem('this building gives science, and your ability pays research each time a science building is added in the capital, so it could pay again and again. Remove the science from this building.');
    }
    const box = replay ? columnLabel('Buildings', replay) : view.rows('Building_FreeUnits').length ? childTableSpec('Building_FreeUnits')!.label : undefined;
    if (box) {
      problem(`this building has “${box}”, which the game would give again each time the building comes and goes. Clear it in the building, also if it came from the building it is based on.`);
    }
  }
  const given = promo ? undefined : routesOf(itemView(target, views))[0];
  if (given) problem(`this building is already given by ${given.by}. Use a building nothing else gives.`);
}

export function civilizationsWithRules(project: ModProject): RuleOwner[] {
  return project.components.filter((c): c is RuleOwner => c.area === 'civilization' && !!c.ext.gameplayRules?.length);
}

/**
 * Whether the mod runs a script while a game is played (it is then single player only, modinfo.ts): a civilization's
 * effects, or a resource scattered over the map.
 */
export const hasScriptEffects = (project: ModProject) => civilizationsWithRules(project).length > 0 || hasScatter(project);

/**
 * The building every city of a new civilization gets free (Traits.FreeBuilding), which holds the yields of the
 * per-resident and per-technology table forms: none yet, one of this mod's (`own`; `shared` when others can have it
 * too, so what it gives is not this civilization's alone), or a game building, whose rows would change for every player
 * (`other`).
 */
export function freeBuildingCarrier(project: ModProject, civ: CivilizationComponent):
  | { kind: 'none' }
  | { kind: 'own'; building: BuildingComponent; shared: boolean }
  | { kind: 'other'; type: string } {
  const type = civ.ext.ability.columns.FreeBuilding;
  if (typeof type !== 'string' || !type) return { kind: 'none' };
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const building = project.components.find((c): c is BuildingComponent => isNew(c, 'building') && componentTypeName('building', c, prefix) === type);
  if (!building) return { kind: 'other', type };
  const { availability } = building.ext;
  const shared = availability.mode !== 'freeOnly' && !(availability.mode === 'unique' && availability.civilizationComponentId === civ.id);
  return { kind: 'own', building, shared };
}

/** A game civilization's unique ability (its leader's first trait), which its table forms change. */
export function gameAbilityOf(civType: string): string | undefined {
  const leader = DB_CIVILIZATIONS.find(x => x.type === civType)?.leader;
  const table = BASE_CHILD.Leader_Traits;
  const row = leader ? table?.rows[leader]?.[0] : undefined;
  const at = table?.columns.indexOf('TraitType') ?? -1;
  const trait = row && at >= 0 ? row[at] : undefined;
  return typeof trait === 'string' ? trait : undefined;
}
