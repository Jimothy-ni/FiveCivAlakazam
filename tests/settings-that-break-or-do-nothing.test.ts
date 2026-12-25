/**
 * What following every setting of abilities, units, eras, World Congress projects, promotions, improvements, game speeds, leaders, difficulties, resources, features,
 * natural wonders, victories and projects into the game's code changed, one table per kind of fix: a setting the game
 * never uses is tagged, a value that breaks the game is refused, a gift nobody has is stopped, and what a change must
 * write beside its own box. (Each rule's own two cases: tests/item-rules.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newEra, newGameSpeed, newHandicap, newLeagueReward, newProject, newPromotion, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { columnLabel, columnWords } from '../src/core/schema/tableFields';
import { DB_PROMOTIONS, DB_TRAITS } from '../src/core/schema/civ5db.generated';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../src/core/schema/tableFields/promotions';
import { gameValue } from '../src/core/itemView';
import { componentTypeName } from '../src/core/ids';
import { baseChildRows } from '../src/core/schema/baseRows';
import { areaLayout } from '../src/core/schema/editorLayout';
import { WORDS } from '../src/core/vocabulary';
import { ADVICE_BYTES, adviceBytes } from '../src/core/validate/validateAiLeaning';
import type { ModComponent, ModProject } from '../src/core/types';
import { changeOf, onlyOneCivsUnit, promotionPair } from './support/settingsRuleCases';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('Settings', 'T', { typePrefix: '' });
  p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
  p.components.push(...components);
  return p;
}
const issues = (c: ModComponent, ...others: ModComponent[]) => validateProject(project(...others, c)).filter((i) => i.componentId === c.id);
const written = (...c: ModComponent[]) => generateMod(project(...c)).files.map((f) => f.content).join('\n');

describe('a setting the game never uses', () => {
  it.each<readonly [string, string]>([
    ['Leaders', 'DiploBalance'],
    ['HandicapInfos', 'AttitudeChange'],
    ['Improvements', 'ResourceExtractionMod'],
    ['Improvements', 'ImprovementPillage'],
    ['Resources', 'TechObsolete'],
    ...['NoBarbUnits', 'CulturePercent', 'LeaguePercent', 'SoundtrackSpace', 'AudioUnitVictoryScript', 'AudioUnitDefeatScript', 'FirstSoundtrackFirst', 'EventChancePerTurn'].map((c) => ['Eras', c] as const),
    ...['RushBuilding', 'IgnoreBuildingDefense', 'MilitarySupport', 'Mechanized'].map((c) => ['Units', c] as const),
  ])('%s.%s says so in its name and its hint', (table, column) => {
    const words = columnWords(table, column)!;
    expect(words.spec.label).toContain(WORDS.noEffectTag);
    expect(words.spec.noEffect).toBeTruthy();
    expect(words.spec.hint).toMatch(/never/);
  });
});

describe('a value that breaks the game is refused, and the lowest safe one is not', () => {
  const speed = (columns: object) => ({ ...newGameSpeed('Brisk'), columns }) as ModComponent;
  const level = (columns: object) => ({ ...newHandicap('Gentle'), columns }) as ModComponent;
  const era = (columns: object) => ({ ...newEra('Steam Age'), columns }) as ModComponent;
  const reward = (columns: object) => ({ ...newLeagueReward('Laurels'), columns }) as ModComponent;
  it.each([
    ['GameSpeeds', 'ReligiousPressureAdjacentCity', speed, -1, 0],
    ['HandicapInfos', 'BarbCampGold', level, 0, 1],
    ['HandicapInfos', 'CityProductionNumOptionsConsidered', level, 0, 1],
    ['HandicapInfos', 'TechNumOptionsConsidered', level, 0, 1],
    ['HandicapInfos', 'PolicyNumOptionsConsidered', level, 0, 1],
    ['LeagueProjectRewards', 'GoldenAgePoints', reward, -1, 1],
    ['LeagueProjectRewards', 'CityStateInfluenceBoost', reward, -1, 1],
    ['Eras', 'StartPercent', era, 100, 99],
    ['Eras', 'StartingUnitMultiplier', era, 0, 1],
  ] as const)('%s.%s', (table, column, make, bad, good) => {
    const errors = (value: number) => issues(make({ [column]: value })).filter((i) => i.severity === 'error' && i.field === column).map((i) => i.message);
    expect(errors(bad)).toHaveLength(1);
    expect(errors(bad)[0]).toContain(columnLabel(table, column));
    expect(errors(good)).toEqual([]);
  });

  it('an amount per tile of 0', () => {
    const iron = changeOf('resource', 'RESOURCE_IRON', { lists: { Resource_QuantityTypes: { added: [{ Quantity: 0 }] } } });
    expect(issues(iron).filter((i) => i.severity === 'error' && i.field === 'Resource_QuantityTypes')).toHaveLength(1);
  });

  it('a list of amounts longer than the rule for its length, which a mod may raise', () => {
    const five = changeOf('resource', 'RESOURCE_IRON', { lists: { Resource_QuantityTypes: { added: [11, 12, 13].map((Quantity) => ({ Quantity })) } } });
    const rule = newTweak('Longer lists');
    rule.area = 'defines';
    rule.columns = { NUM_RESOURCE_QUANTITY_TYPES: 5 };
    const room = (...others: ModComponent[]) => issues(five, ...others).filter((i) => /the game has room for/.test(i.message));
    expect(room()).toHaveLength(1);
    expect(room(rule)).toEqual([]);
  });
});

describe('a unit or building nobody has', () => {
  const hall = (over: Partial<ReturnType<typeof newBuilding>>) => ({ ...newBuilding('Hall'), row: { new: 'BUILDING_MONUMENT' }, ...over }) as ReturnType<typeof newBuilding>;
  const crash = (c: ModComponent, ...others: ModComponent[]) => issues(c, ...others).filter((i) => /crash|breaks/.test(i.message)).map((i) => i.severity);
  const gives = (UnitType: string) => ({ Building_FreeUnits: { added: [{ UnitType, NumUnits: 1 }] } });

  it('city-states: an ordinary building is stopped, a wonder warned about, one civilization’s own let through', () => {
    const civ = newCivilization('Atlantis');
    for (const lists of [gives('UNIT_SCOUT'), gives('UNIT_CARAVAN'), gives('UNIT_ARCHAEOLOGIST')]) {
      expect(crash(hall({ lists }))).toEqual(['error']);
      expect(crash(hall({ lists, ext: { availability: { mode: 'wonder' } } }))).toEqual(['warning']);
      expect(crash(hall({ lists, ext: { availability: { mode: 'unique', civilizationComponentId: civ.id } } }), civ)).toEqual([]);
    }
    expect(crash(hall({ lists: gives('UNIT_WARRIOR') }))).toEqual([]);
    expect(crash(hall({ columns: { FreeBuilding: 'BUILDINGCLASS_LIBRARY' } }))).toEqual([]);
  });

  it('a copy of Petra, which city-states can build as they cannot Petra, is told of the Caravan it keeps', () => {
    expect(crash({ ...newBuilding('Rose City'), row: { new: 'BUILDING_PETRA' } } as ModComponent)).toEqual(['error']);
  });

  it('a unit for one civilization only is fine from that civilization’s own building, ability and start', () => {
    const { unit, civ, cls, type } = onlyOneCivsUnit();
    expect(crash(hall({ lists: gives(type), ext: { availability: { mode: 'unique', civilizationComponentId: civ.id } } }), civ, unit)).toEqual([]);
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnit: cls, FreeUnitPrereqTech: 'TECH_SAILING' };
    civ.lists = { ...civ.lists, Civilization_FreeUnits: { added: [{ UnitClassType: cls, Count: 1, UnitAIType: 'UNITAI_ATTACK' }] } };
    expect(issues(civ, unit).filter((i) => /Trident Guard/.test(i.message))).toEqual([]);
  });

  it('no game ability is said to give what its civilization has not', () => {
    for (const t of DB_TRAITS) {
      const FreeUnit = gameValue('Traits', t.type, 'FreeUnit');
      if (typeof FreeUnit === 'string' && FreeUnit) expect(crash(changeOf('trait', t.type, { columns: { FreeUnit } }))).toEqual([]);
    }
  });
});

describe('promotions that need each other', () => {
  it('both are refused, and one that can be had another way first is not', () => {
    const [a, b] = promotionPair();
    const ring = (c: ModComponent, o: ModComponent) => issues(c, o).filter((i) => /come back to it/.test(i.message)).map((i) => i.severity);
    expect(ring(a, b)).toEqual(['error']);
    expect(ring(b, a)).toEqual(['error']);
    // The game asks the first of the "one of these" that is valid and stops: Drill I needs nothing, so it never goes round.
    a.columns = { ...a.columns, PromotionPrereqOr1: 'PROMOTION_DRILL_1', PromotionPrereqOr2: a.columns.PromotionPrereqOr1! };
    expect(ring(a, b)).toEqual([]);
  });

  it('none of the game’s own is one', () => {
    for (const p of DB_PROMOTIONS) {
      const first = gameValue('UnitPromotions', p.type, PROMOTION_PREREQ_OR_COLUMNS[0]!);
      if (typeof first !== 'string' || !first) continue;
      expect(issues(changeOf('promotion', p.type, { columns: { [PROMOTION_PREREQ_OR_COLUMNS[0]!]: first } })).filter((i) => /come back to it/.test(i.message)), p.type).toEqual([]);
    }
  });
});

describe('where a map places the Great Barrier Reef and the Rock of Gibraltar', () => {
  it('its land and coast rules are dimmed with their note, as its other rules are: the map reads none of them for these two', () => {
    const basics = areaLayout('naturalWonder', 'change')!.tabs.find((t) => t.id === 'basics')!;
    const frame = basics.slots.find((s) => typeof s === 'object' && s.t === 'frame' && s.dim === 'naturalWonder.ownMethod');
    expect(JSON.stringify(frame)).toContain('"id":"land"');
    expect(JSON.stringify(frame)).not.toContain('"id":"often"');
  });
});

describe('an advisor’s advice', () => {
  it('is measured in every language as the game counts it', () => {
    const English = 'Build more ships.';
    const strategy = (words: string) => {
      const t = changeOf('militaryStrategy', 'MILITARYAISTRATEGY_EMPIRE_DEFENSE', { columns: { Advisor: 'MILITARY' } });
      t.texts = { AdvisorCounsel: English };
      const key = generateMod(project(t)).writtenTexts!.find((w) => w.text === English)!.key!;
      t.translations = [{ key, of: English, words: { ru_RU: words } }];
      return issues(t).filter((i) => i.severity === 'error').map((i) => i.message);
    };
    // 256 Russian letters are 512 bytes: one more than the game has room for.
    expect(strategy('ж'.repeat(255))).toEqual([]);
    expect(strategy('ж'.repeat(256))).toEqual([expect.stringMatching(/Russian advice is too long.* 512 of the 511 places/)]);
    expect(adviceBytes('a\nb')).toBe('a[NEWLINE]b'.length);
    expect(ADVICE_BYTES).toBe(511);
  });
});

describe('what a change writes beside its box', () => {
  it('a renamed specialist’s slots have a name, under the key the building’s tooltip looks for', () => {
    const t = changeOf('specialist', 'SPECIALIST_SCIENTIST', {});
    t.texts = { Description: 'Scholar' };
    const xml = written(t);
    const key = /Description["']?\s*=\s*'(TXT_KEY_[A-Z0-9_]+)'/.exec(xml)![1]!;
    expect(xml).toContain(`<Row Tag="${key}_SLOTS">\n\t\t\t<Text>Scholar Slots:</Text>`);
  });

  it.each([['RESOURCECLASS_LUXURY', 2], ['RESOURCECLASS_BONUS', 0], ['RESOURCECLASS_RUSH', 1]])('a resource made %s is used as one (%i)', (kind, usage) => {
    expect(written(changeOf('resource', 'RESOURCE_WHEAT', { columns: { ResourceClassType: kind } }))).toMatch(new RegExp(`“?ResourceUsage”? = ${usage}\\b`));
  });

  it('a new civilization with no spy names has one, since the game crashes with none; a change that takes all away is refused', () => {
    expect(written(newCivilization('Atlantis'))).toContain('<Text>Agent</Text>');
    const named = newCivilization('Lemuria');
    named.lists = { ...named.lists, Civilization_SpyNames: { added: [{ SpyName: 'Nemo' }] } };
    expect(written(named)).not.toContain('<Text>Agent</Text>');
    const removed = baseChildRows('Civilization_SpyNames', 'CIVILIZATION_AMERICA').map((r) => ({ ...r }));
    expect(removed.length).toBeGreaterThan(0);
    const nameless = changeOf('civilization', 'CIVILIZATION_AMERICA', { lists: { Civilization_SpyNames: { removed } } });
    expect(issues(nameless).filter((i) => i.field === 'Civilization_SpyNames').map((i) => [i.severity, /it has no spy names/.test(i.message)])).toEqual([['error', true]]);
  });
});

describe('a box that needs another one', () => {
  const said = (c: ModComponent, words: RegExp, ...others: ModComponent[]) => issues(c, ...others).filter((i) => words.test(i.message)).map((i) => i.severity);

  it('cargo: a promotion of the mod that gives room is enough', () => {
    const hold = Object.assign(newPromotion('Hold'), { columns: { CargoChange: 2 } });
    const ship = (PromotionType?: string) => changeOf('unit', 'UNIT_TRIREME', { columns: { SpecialCargo: 'SPECIALUNIT_FIGHTER' }, lists: PromotionType ? { Unit_FreePromotions: { added: [{ PromotionType }] } } : {} });
    expect(said(ship(), /no room for any/)).toEqual(['warning']);
    expect(said(ship('PROMOTION_CARGO_II'), /no room for any/)).toEqual([]);
    expect(said(ship(componentTypeName('promotion', hold, '')), /no room for any/, hold)).toEqual([]);
  });

  it('a building bought with faith: said until the building itself allows it', () => {
    const belief = changeOf('belief', 'BELIEF_CATHEDRALS', { lists: { Belief_BuildingClassFaithPurchase: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET' }] } } });
    const market = changeOf('building', 'BUILDING_MARKET', { columns: { UnlockedByBelief: 1, FaithCost: 200 } });
    expect(said(belief, /cannot be bought with faith yet/)).toEqual(['warning']);
    expect(said(belief, /cannot be bought with faith yet/, market)).toEqual([]);
  });

  it('a promotion no unit can take, from a policy as from a technology', () => {
    const lost = newPromotion('Nobody’s');
    const added = [{ PromotionType: componentTypeName('promotion', lost, '') }];
    expect(said(changeOf('policy', 'POLICY_DISCIPLINE', { lists: { Policy_FreePromotions: { added } } }), /reaches no unit/, lost)).toEqual(['warning']);
    expect(said(changeOf('technology', 'TECH_POTTERY', { lists: { Technology_FreePromotions: { added } } }), /reaches no unit/, lost)).toEqual(['warning']);
  });

  it('a free unit with no technology is given at the start: nothing is said', () => {
    expect(said(changeOf('trait', 'TRAIT_WONDER_BUILDER', { columns: { FreeUnit: 'UNITCLASS_WARRIOR' } }), /technology/)).toEqual([]);
  });

  it('none of the game’s own rows is told so when a change repeats its value', () => {
    for (const type of ['UNIT_CARRIER', 'UNIT_NUCLEAR_SUBMARINE', 'UNIT_MISSILE_CRUISER']) expect(said(changeOf('unit', type, { columns: { DomainCargo: String(gameValue('Units', type, 'DomainCargo') ?? '') } }), /no room for any/), type).toEqual([]);
    expect(said(changeOf('unit', 'UNIT_WORKBOAT', { columns: { PrereqResources: 1 } }), /only for ships/)).toEqual([]);
    expect(said(changeOf('trait', 'TRAIT_LONG_COUNT', { columns: { MayaCalendarBonuses: 1 } }), /which is the Maya’s/)).toEqual([]);
  });
});
