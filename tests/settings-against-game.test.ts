/**
 * What the game's code does with a box, one test for each kind of thing it can do: never use it, count it as Yes or No,
 * count only whole hundreds, need another box, break on a large number. The tables below are the boxes; the reasons,
 * with the game's file and line, stand beside each box or rule.
 */
import { describe, expect, it } from 'vitest';
import { newBelief, newBuilding, newCivilization, newGoodyHut, newPolicy, newProject, newTechnology, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { allSettings } from '../src/core/settings';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { DESCRIPTION_PLACES } from '../src/core/schema/changeTextPlaces';
import { changeHelpWords } from '../src/core/schema/fieldLabels';
import { columnWords } from '../src/core/schema/tableFields';
import { GAME_INT_MAX, type ColumnFlagSpec } from '../src/core/schema/tableFields/types';
import { RARELY_USED, WORDS } from '../src/core/vocabulary';
import { TABLE_FIELDS, columnSpec } from '../src/core/schema/tableFields';
import { validateProject } from '../src/core/validate';
import { MANY_CITIES, MOST_AT_ONCE, MOST_TILES, NUMBER_RULES, ONE_BY_ONE, TILE_RANGES, researchSum } from '../src/core/validate/numberRules';
import { NEEDS, NEEDS_RULES } from '../src/core/validate/needsRules';
import { WHOLE_HUNDREDS } from '../src/core/wholeHundreds';
import { searchAdd } from '../src/renderer/src/addChoices';
import type { ChildRowsEdit, ModComponent, TweakComponent, TweakTarget, ValidationIssue } from '../src/core/types';

function project(...components: ModComponent[]) {
  const p = newProject('Settings', 'T', { typePrefix: '' });
  p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
  p.components.push(...components);
  return p;
}
type Columns = Record<string, string | number | boolean | null>;
function change(area: TweakTarget, type: string, columns: Columns = {}, lists?: Record<string, ChildRowsEdit>): TweakComponent {
  const t = newTweak(`${type} changes`);
  t.area = area;
  t.row = { existing: type };
  t.columns = columns;
  if (lists) t.lists = lists;
  return t;
}
/** The rules of the two files under test that found something in the cases below. */
const raised = new Set<string>();
for (const rule of [...NUMBER_RULES, ...NEEDS_RULES]) {
  const check = rule.check;
  (rule as { check: typeof check }).check = (view) => {
    const found = check(view);
    if (found.length > 0) raised.add(rule.id);
    return found;
  };
}
const issuesOf = (c: ModComponent, ...others: ModComponent[]): ValidationIssue[] => validateProject(project(...others, c)).filter((i) => i.componentId === c.id);
const about = (field: string, issues: ValidationIssue[]) => issues.filter((i) => i.field === field);
/** A game row of each area to change. */
const ROW: Partial<Record<TweakTarget, string>> = {
  policy: 'POLICY_LEGALISM', belief: 'BELIEF_TITHE', building: 'BUILDING_MONUMENT', technology: 'TECH_POTTERY', goodyHut: 'GOODY_CULTURE', worldSize: 'WORLDSIZE_HUGE',
  unit: 'UNIT_WARRIOR', promotion: 'PROMOTION_SENTRY', trait: 'TRAIT_GREAT_EXPANSE', improvement: 'IMPROVEMENT_GOODY_HUT', resource: 'RESOURCE_SILK', gameSpeed: 'GAMESPEED_MARATHON', handicap: 'HANDICAP_PRINCE', era: 'ERA_ANCIENT',
};

/** Boxes the game never uses, by table. */
const UNUSED: readonly (readonly [TweakTarget, string, string, string | number])[] = [
  ...(['HappyPerMilitaryUnit', 'SpecialistProductionModifier', 'SpecialistUpgradeModifier', 'FreeSpecialist', 'UnitSightRangeChange', 'BaseFreeMilitaryUnits', 'FreeUnitsPopulationPercent',
    'FreeMilitaryUnitsPopulationPercent', 'GoldPerMilitaryUnit', 'UnitSupplyMod', 'RiggingElectionModifier'] as const).map((c) => ['policy', 'Policies', c, 5] as const),
  ...(['CityStateFriendshipModifier', 'FaithFromDyingUnits', 'LandBarbarianConversionPercent'] as const).map((c) => ['belief', 'Beliefs', c, 5] as const),
  ['belief', 'Beliefs', 'ResourceRevealed', 'RESOURCE_IRON'],
  ['building', 'Buildings', 'AllowsRangeStrike', 1],
  ['building', 'Buildings', 'UnlockedByLeague', 1],
  ['technology', 'Technologies', 'AIWeight', 5],
  ['technology', 'Technologies', 'AITradeModifier', 5],
];

describe('a box the game never uses', () => {
  it.each(UNUSED)('%s %s.%s is tagged, says why, warns and is still written', (area, table, column, value) => {
    const spec = columnWords(table, column)!.spec;
    expect(spec.label.endsWith(WORDS.noEffectTag)).toBe(true);
    expect(spec.noEffect).toBeTruthy();
    expect(spec.hint).toMatch(/never|does nothing|no city can|does not change|seems to do nothing/i);
    const c = change(area, ROW[area]!, { [column]: value });
    expect(about(column, issuesOf(c)).filter((i) => /does nothing in the game/.test(i.message)).map((i) => i.severity)).toEqual(['warning']);
    const written = generateMod(project(c)).files.map((f) => String('content' in f ? f.content : '')).join('\n');
    expect(written).toContain(column);
  });

  it('is kept with the rarely used settings, never among those that work', () => {
    const elsewhere = UNUSED.filter(([, table, column]) => columnSpec(table, column)!.group.label !== RARELY_USED).map((u) => u[2]);
    expect(elsewhere).toEqual([]);
  });

  it('is not offered to a search for a goal, only to one for its whole name', () => {
    const settings = (q: string) => searchAdd(q, [], false).filter((r) => r.key.startsWith('setting:') && r.words.includes(WORDS.noEffectTag)).map((r) => r.words);
    for (const q of ['sight', 'military unit', 'specialist', 'convert', 'ranged strike']) expect(settings(q), q).toEqual([]);
    expect(settings('Extra sight for units').length).toBeGreaterThan(0);
  });

  it('a keyboard control’s words are tagged and warned about', () => {
    const words = allSettings().filter((s) => s.kind === 'tweak' && s.area === 'control' && ['Description', 'Help', 'DisabledHelp'].includes(s.column ?? ''));
    expect(words).toHaveLength(3);
    for (const w of words) expect(w.label, w.id).toContain(WORDS.noEffectTag);
    const c = change('control', TWEAK_TARGETS.find((t) => t.target === 'control')!.groups[0]!.options[0]!.value);
    c.texts = { Help: 'Ends it.' };
    expect(about('texts.Help', issuesOf(c)).map((i) => i.severity)).toContain('warning');
  });
});

describe('a Yes/No box that was a number', () => {
  const boxes = Object.entries(TABLE_FIELDS).flatMap(([table, f]) => f.groups.flatMap((g) => (g.flags ?? []).filter((x: ColumnFlagSpec) => x.wasNumber).map((x) => [table, x.column] as const)));
  const AREA: Record<string, TweakTarget> = { Policies: 'policy', Buildings: 'building', Technologies: 'technology', Traits: 'trait' };
  it('there are eight', () => expect(boxes.map((b) => b[1]).sort()).toEqual(['ExtraWaterSeeFrom', 'FreeSocialPoliciesPerEra', 'HappinessPerGarrisonedUnit', 'InstantSpyRankChange', 'MilitaryFoodProduction', 'MinorGreatPeopleAllies', 'MinorResourceBonus', 'MinorScienceAllies']));
  it.each(boxes)('%s.%s: an older project’s 3 is a warning and is written as it was', (table, column) => {
    const c = change(AREA[table]!, ROW[AREA[table]!]!, { [column]: 3 });
    expect(about(column, issuesOf(c)).map((i) => i.severity)).toEqual(['warning']);
    expect(generateMod(project(c)).files.map((f) => String('content' in f ? f.content : '')).join('\n')).toMatch(new RegExp(`${column}\\W+3\\b`));
    expect(about(column, issuesOf(change(AREA[table]!, ROW[AREA[table]!]!, { [column]: 1 })))).toEqual([]);
  });
});

/** The value that breaks the game, and the largest the box takes. */
const LIMITS: readonly (readonly [TweakTarget, string, number, number])[] = [
  ['goodyHut', 'MapOffset', 100000, 200],
  ['goodyHut', 'MapRange', 100000, 200],
  ['goodyHut', 'RevealNearbyBarbariansRange', 100000, 200],
  ['goodyHut', 'GoldRandAmount', 65536, 65535],
  ['technology', 'Cost', 999999, 50000],
  ['worldSize', 'ResearchPercent', 2200, 500],
  ['worldSize', 'NumCitiesTechCostMod', 100, 25],
  ['building', 'SpyRankChange', 3, 2],
];
describe('a number that breaks the game', () => {
  it.each(LIMITS)('%s %s: %d is refused, %d is not', (area, column, bad, most) => {
    const errors = (v: number) => about(column, issuesOf(change(area, ROW[area]!, { [column]: v }))).filter((i) => i.severity === 'error');
    expect(errors(bad).length).toBeGreaterThan(0);
    expect(errors(most)).toEqual([]);
  });

  it.each(Object.entries(TILE_RANGES).flatMap(([area, t]) => t.columns.map((c) => [area as TweakTarget, c] as const)))('%s %s: a range wider than any map is refused', (area, column) => {
    const says = (v: number) => about(column, issuesOf(change(area, ROW[area]!, { [column]: v }))).filter((i) => i.severity === 'error' && /makes it hang/.test(i.message)).length;
    expect([says(MOST_TILES + 1), says(MOST_TILES)]).toEqual([1, 0]);
  });

  it.each(Object.entries(ONE_BY_ONE).flatMap(([area, t]) => t.columns.map((c) => [area as TweakTarget, c] as const)))('%s %s: more than the game can give one by one is refused', (area, column) => {
    const item = (v: number): ModComponent => {
      if (area !== 'civilization') return change(area, ROW[area]!, { [column]: v });
      const civ = newCivilization('Folk');
      civ.ext.ability.columns = { [column]: v };
      return civ;
    };
    const says = (v: number) => about(column, issuesOf(item(v))).filter((i) => i.severity === 'error').length;
    expect([says(MOST_AT_ONCE + 1), says(MOST_AT_ONCE)]).toEqual([1, 0]);
  });

  it.each([['building', 'Building_FreeUnits', { UnitType: 'UNIT_WORKER', NumUnits: 100000 }], ['policy', 'Policy_FreeUnitClasses', { UnitClassType: 'UNITCLASS_WORKER', Count: 100000 }]] as const)('%s: a list that gives 100,000 of a unit is refused', (area, table, row) => {
    expect(about(table, issuesOf(change(area, ROW[area]!, {}, { [table]: { added: [{ ...row }] } }))).filter((i) => /makes it hang/.test(i.message)).map((i) => i.severity)).toEqual(['error']);
  });

  it('an ancient ruin cannot give more gold than a treasury holds', () => {
    const hut = { ...newGoodyHut('Hoard'), columns: { Gold: 50, NumGoldRandRolls: 100000, GoldRandAmount: 65535 } };
    expect(issuesOf(hut).filter((i) => /more than the game can count in a treasury/.test(i.message)).map((i) => i.severity)).toEqual(['error']);
  });

  it('a map smaller than the game’s smallest is warned about', () => {
    for (const [column, bad, fine] of [['GridWidth', 10, 40], ['GridHeight', 10, 24]] as const) {
      expect(about(column, issuesOf(change('worldSize', 'WORLDSIZE_DUEL', { [column]: bad }))).map((i) => i.severity)).toEqual(['warning']);
      expect(about(column, issuesOf(change('worldSize', 'WORLDSIZE_STANDARD', { [column]: fine })))).toEqual([]);
    }
  });
});

describe('the sum of a technology’s cost', () => {
  const sums = (issues: ValidationIssue[]) => issues.filter((i) => /the largest number it can hold/.test(i.message) && /the game’s sum/.test(i.message)).map((i) => [i.severity, i.field]);

  it('the game’s own settings stay far under what it can count, with many cities', () => {
    // Future Tech on Marathon: each map size with its own percentages.
    for (const [percent, perCity] of [[100, 5], [110, 5], [120, 3], [130, 2]] as const) expect(researchSum(9500, [100, 300, 100, percent], perCity, MANY_CITIES)).toBeLessThan(GAME_INT_MAX / 2);
  });

  it('the largest cost the box takes is safe for one city on Huge at Marathon speed', () => {
    expect(researchSum(50000, [100, 300, 100, 130], 2, 1)).toBeLessThan(GAME_INT_MAX);
    expect(researchSum(56000, [100, 300, 100, 130], 2, 1)).toBeGreaterThan(GAME_INT_MAX);
  });

  it.each([
    ['a dear technology', 'technology', 'Cost', 45000, 'warning'],
    ['a technology within reach', 'technology', 'Cost', 12000, undefined],
    ['a dear map size', 'worldSize', 'ResearchPercent', 500, 'warning'],
    ['a map size where each city costs', 'worldSize', 'NumCitiesTechCostMod', 25, 'warning'],
    ['a slow game', 'gameSpeed', 'ResearchPercent', 3000, 'error'],
    ['a somewhat slower game', 'gameSpeed', 'ResearchPercent', 400, undefined],
    ['a hard difficulty', 'handicap', 'ResearchPercent', 2000, 'error'],
    ['a dear starting era', 'era', 'ResearchPercent', 2000, 'error'],
  ] as const)('%s', (_what, area, column, value, severity) => {
    expect(sums(issuesOf(change(area, ROW[area]!, { [column]: value })))).toEqual(severity ? [[severity, column]] : []);
  });

  it('counts what the mod’s other parts do to it: each alone is fine, together they are not', () => {
    const tech = { ...newTechnology('Late Science'), columns: { Era: 'ERA_FUTURE', GridX: 17, GridY: 1, Cost: 20000 } };
    const speed = change('gameSpeed', 'GAMESPEED_MARATHON', { ResearchPercent: 600 });
    expect(sums(issuesOf(tech))).toEqual([]);
    expect(sums(issuesOf(speed))).toEqual([]);
    expect(sums(issuesOf(tech, speed)).map((s) => s[1])).toEqual(['Cost']);
    expect(sums(issuesOf(speed, tech)).map((s) => s[1])).toEqual(['ResearchPercent']);
  });

  it('the number a message offers is one the check accepts', () => {
    const message = issuesOf(change('gameSpeed', 'GAMESPEED_MARATHON', { ResearchPercent: 3000 })).find((i) => /the game’s sum/.test(i.message))!.message;
    const best = Number(/Type ([\d,]+) or less/.exec(message)![1]!.replace(/,/g, ''));
    expect(sums(issuesOf(change('gameSpeed', 'GAMESPEED_MARATHON', { ResearchPercent: best })))).toEqual([]);
  });
});

/** Each box that needs another: a change that sets the one alone, and both. */
const ALONE: Record<string, { type: string; columns: Columns; lists?: Record<string, ChildRowsEdit>; both: Columns }> = {
  'belief.wonderProductionNeedsEra': { type: 'BELIEF_TITHE', columns: { WonderProductionModifier: 20 }, both: { ObsoleteEra: 'ERA_MEDIEVAL' } },
  'belief.doublingNeedsStrength': { type: 'BELIEF_TITHE', columns: { SpreadModifierDoublingTech: 'TECH_POTTERY' }, both: { SpreadStrengthModifier: 25 } },
  'building.faithPriceNeedsBelief': { type: 'BUILDING_MONUMENT', columns: { FaithCost: 200 }, both: { UnlockedByBelief: 1 } },
  'building.specialistSlotsNeedKind': { type: 'BUILDING_MONUMENT', columns: { SpecialistCount: 1 }, both: { SpecialistType: 'SPECIALIST_ARTIST' } },
  'building.greatWorkSlotsNeedKind': { type: 'BUILDING_MONUMENT', columns: { GreatWorkCount: 1 }, both: { GreatWorkSlotType: 'GREAT_WORK_SLOT_MUSIC' } },
  'policy.freeUnitsNeedSwitch': { type: 'POLICY_LEGALISM', columns: { NumFreeGreatPeople: 1 }, both: { IncludesOneShotFreeUnits: 1 } },
};
describe('a box that needs another one', () => {
  it('every pair has a case', () => expect(Object.keys(ALONE).sort()).toEqual(NEEDS.map((n) => n.id).sort()));
  it.each(NEEDS.map((n) => [n.id, n] as const))('%s: warned about on the box that is missing, and not with both', (id, n) => {
    const { type, columns, both } = ALONE[id]!;
    const found = (c: Columns) => about(n.needs, issuesOf(change(n.area, type, c))).map((i) => i.severity);
    expect(found(columns)).toEqual([n.breaks ? 'error' : 'warning']);
    expect(found({ ...columns, ...both })).toEqual([]);
  });

  it('holds for new items: what they start with counts', () => {
    const news = [
      { ...newBelief('Builders'), columns: { WonderProductionModifier: 20 }, row: { new: 'BELIEF_TITHE' } },
      { ...newBuilding('Chapel'), columns: { FaithCost: 200 }, row: { new: 'BUILDING_MONUMENT' } },
      { ...newPolicy('Volunteers'), row: { new: 'POLICY_LEGALISM' }, lists: { Policy_FreeUnitClasses: { added: [{ UnitClassType: 'UNITCLASS_WORKER', Count: 1 }] } } },
    ] as ModComponent[];
    expect(news.map((c) => issuesOf(c).filter((i) => ['ObsoleteEra', 'UnlockedByBelief', 'IncludesOneShotFreeUnits'].includes(i.field ?? '')).length)).toEqual([1, 1, 1]);
    // A copy of the Pagoda keeps both boxes, a copy of Monument to the Gods its era.
    expect(about('UnlockedByBelief', issuesOf({ ...newBuilding('Shrine of Bells'), row: { new: 'BUILDING_PAGODA' } } as ModComponent))).toEqual([]);
  });

  it('free units in the list need the switch too', () => {
    const units = { Policy_FreeUnitClasses: { added: [{ UnitClassType: 'UNITCLASS_WORKER', Count: 1 }] } };
    expect(about('IncludesOneShotFreeUnits', issuesOf(change('policy', 'POLICY_LEGALISM', {}, units))).map((i) => i.severity)).toEqual(['warning']);
  });
});

describe('a number that works otherwise than it seems', () => {
  it.each(Object.entries(WHOLE_HUNDREDS).filter(([area]) => area !== 'civilization').flatMap(([area, t]) => t.columns.map((c) => [area as TweakTarget, c] as const)))('%s %s counts only whole hundreds', (area, column) => {
    const found = (v: number) => about(column, issuesOf(change(area, ROW[area]!, { [column]: v }))).length;
    expect([found(50), found(150), found(-10), found(100), found(200)]).toEqual([1, 1, 1, 0, 0]);
  });

  it('a new civilization’s own ability counts them the same way', () => {
    const raiders = newCivilization('Raiders');
    raiders.ext.ability = { ...raiders.ext.ability, columns: { ...raiders.ext.ability.columns, PlunderModifier: 50 } };
    expect(issuesOf(raiders).filter((i) => /only whole hundreds/.test(i.message)).map((i) => i.severity)).toEqual(['warning']);
  });

  it.each([
    ['SpyRankChange', 1],
    ['HappinessPerXPolicies', 2],
  ] as const)('%s adds up over cities: fine on a wonder, a warning on an ordinary building', (column, value) => {
    const found = (c: ModComponent) => about(column, issuesOf(c)).map((i) => i.severity);
    expect(found(change('building', 'BUILDING_MONUMENT', { [column]: value }))).toEqual(['warning']);
    expect(found(change('building', 'BUILDING_STONEHENGE', { [column]: value }))).toEqual([]);
    const ordinary = { ...newBuilding('Bureau'), columns: { [column]: value }, row: { new: 'BUILDING_MONUMENT' } };
    expect(found(ordinary as ModComponent)).toEqual(['warning']);
  });

  it.each([
    ['policy', 'NumExtraBuilders', 1],
    ['policy', 'StrategicResourceMod', 25],
    ['technology', 'FirstFreeUnitClass', 'UNITCLASS_SETTLER'],
  ] as const)('%s %s: %s is warned about', (area, column, value) => {
    expect(about(column, issuesOf(change(area, ROW[area]!, { [column]: value }))).map((i) => i.severity)).toEqual(['warning']);
  });
});

describe('where the game shows a description', () => {
  it('every kind of change with the shared words says where', () => {
    const shared = TWEAK_TARGETS.filter((t) => t.helpColumn && !t.textWords?.help).map((t) => t.target);
    expect(shared.filter((t) => !DESCRIPTION_PLACES[t])).toEqual([]);
    expect(Object.keys(DESCRIPTION_PLACES).filter((t) => !shared.includes(t as TweakTarget))).toEqual([]);
    for (const t of TWEAK_TARGETS.filter((x) => shared.includes(x.target))) for (const part of DESCRIPTION_PLACES[t.target]!.split('. ')) expect(changeHelpWords(t).hint, t.target).toContain(part);
  });
});

describe('a number the game cannot use is refused in every place it can be typed', () => {
  it.each([
    ['feature', 'FEATURE_FOREST', 'Movement', -1],
    ['policy', 'POLICY_LEGALISM', 'NumFreeTechs', -2],
    ['policy', 'POLICY_LEGALISM', 'NumFreePolicies', -1],
    ['policy', 'POLICY_LEGALISM', 'GridX', -3],
    ['goodyHut', 'GOODY_CULTURE', 'MapProb', 500],
    ['goodyHut', 'GOODY_CULTURE', 'DamagePrereq', 150],
    ['handicap', 'HANDICAP_PRINCE', 'BarbCampGold', 0],
  ] as const)('%s %s %s %i', (area, type, column, value) => {
    expect(about(column, issuesOf(change(area, type, { [column]: value }))).map((i) => i.severity)).toEqual(['error']);
  });
});

describe('a price in Advanced Start points', () => {
  it.each([
    ['unit', 'UNIT_WARRIOR', 'AdvancedStartCost'],
    ['feature', 'FEATURE_FOREST', 'AdvancedStartRemoveCost'],
    ['route', 'ROUTE_ROAD', 'AdvancedStartCost'],
    ['technology', 'TECH_POTTERY', 'AdvancedStartCost'],
  ] as const)('does nothing, and says so: %s', (area, type, column) => {
    expect(about(column, issuesOf(change(area, type, { [column]: 40 }))).map((i) => [i.severity, /never gives Advanced Start points/.test(i.message)])).toEqual([['warning', true]]);
  });
});

it('every number and needs rule found something in a case of this file (last, once they have run)', () => {
  const ids = [...NUMBER_RULES, ...NEEDS_RULES].map((r) => r.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter((id) => !raised.has(id))).toEqual([]);
});
