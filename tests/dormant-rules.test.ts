/**
 * Dormant global rules: the game reads them, but nothing in the game lets them act; a row a
 * mod can add wakes them (RuleWords.dormantUntil, src/core/dormantRules.ts). Not "(no effect)": a soft note while the
 * mod has no such row, and a warning only when the mod sets the rule without one.
 */

import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModComponent, ModProject } from '../src/core/types';
import { dormantRuleAwake, dormantRuleNote } from '../src/core/dormantRules';
import { RULE_WORDS } from '../src/core/schema/defineWords';
import { BROWSE_RULES, ruleHint, ruleIsLive, ruleTitleByName } from '../src/core/schema/ruleTopics';
import { hintParts } from '../src/core/hintParts';
import { WORDS } from '../src/core/vocabulary';

const DORMANT = ['CULTURE_BOMB_COOLDOWN', 'EXTRA_YIELD', 'FREE_UNIT_HAPPINESS', 'NUM_UNIT_AND_TECH_PREREQS', 'NUM_BUILDING_AND_TECH_PREREQS', 'PATH_DAMAGE_WEIGHT',
  'BUILDER_TASKING_PLOT_EVAL_MULTIPLIER_GOLD', 'BUILDER_TASKING_PLOT_EVAL_MULTIPLIER_SCIENCE', 'BUILDER_TASKING_PLOT_EVAL_MULTIPLIER_CULTURE'];

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Dormant', 'Test');
  p.components.push(...components);
  return p;
};
const rules = (columns: Record<string, number>) => {
  const t = newTweak('Rules');
  t.area = 'defines';
  t.row = { existing: '' };
  t.columns = columns;
  return t;
};
const said = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id).map((i) => [i.severity, i.field, i.message.replace(/^“Rules”: /, '')]);

describe('a rule dormant until a row exists', () => {
  it('is the class of exactly these rules, live, with no "(no effect)" tag', () => {
    expect(Object.entries(RULE_WORDS).filter(([, w]) => w.dormantUntil).map(([name]) => name).sort()).toEqual([...DORMANT].sort());
    for (const name of DORMANT) {
      expect(ruleIsLive(name), name).toBe(true);
      expect(RULE_WORDS[name]!.noEffect, name).toBeUndefined();
      expect(ruleTitleByName(name), name).not.toContain(WORDS.noEffectTag);
      const rule = BROWSE_RULES.find((r) => r.name === name)!;
      // Its hint says what wakes it, once, from the data.
      expect(ruleHint(rule).match(/[Ii]t matters only once /g), name).toHaveLength(1);
      expect(ruleHint(rule), name).toContain(`matters only once ${RULE_WORDS[name]!.dormantUntil!.needs}.`);
    }
  });

  it('a mod without the row: a soft note on the box, and a warning only when the mod sets the rule', () => {
    const empty = projectOf();
    for (const name of DORMANT) {
      expect(dormantRuleAwake(name, empty), name).toBe(false);
      expect(dormantRuleNote(name, empty), name).toBe('Your mod has none yet.');
    }
    const t = rules({ CULTURE_BOMB_COOLDOWN: 5 });
    expect(said(projectOf(t), t.id)).toEqual([['warning', 'CULTURE_BOMB_COOLDOWN', expect.stringMatching(/\(Modders: CULTURE_BOMB_COOLDOWN\) does nothing unless a unit of your mod has its own culture bomb; none does yet\./)]]);
    // A rule that is not dormant gets no note.
    expect(dormantRuleNote('MIN_CITY_RANGE', empty)).toBeUndefined();
    expect(dormantRuleAwake('MIN_CITY_RANGE', empty)).toBeUndefined();
  });

  it('a new unit with its own culture bomb, or one that causes unhappiness, wakes its rule', () => {
    const unit = newUnit('Bard');
    unit.columns = { ...unit.columns, CultureBombRadius: 1 };
    const t = rules({ CULTURE_BOMB_COOLDOWN: 5, FREE_UNIT_HAPPINESS: 100 });
    const p = projectOf(unit, t);
    expect(dormantRuleAwake('CULTURE_BOMB_COOLDOWN', p)).toBe(true);
    expect(dormantRuleNote('CULTURE_BOMB_COOLDOWN', p)).toBeUndefined();
    expect(dormantRuleAwake('FREE_UNIT_HAPPINESS', p)).toBe(false);
    expect(said(p, t.id).map(([, field]) => field)).toEqual(['FREE_UNIT_HAPPINESS']);
    unit.columns = { ...unit.columns, Unhappiness: 1 };
    expect(said(projectOf(unit, t), t.id)).toEqual([]);
  });

  it('a change to a game unit wakes it too', () => {
    const change = newTweak('Warrior');
    change.area = 'unit';
    change.row = { existing: 'UNIT_WARRIOR' };
    change.columns = { CultureBombRadius: 1 };
    expect(dormantRuleAwake('CULTURE_BOMB_COOLDOWN', projectOf(change))).toBe(true);
  });

  it('an ability’s yield threshold wakes only when a leader holds the ability', () => {
    // A game leader given the game's unused TRAIT_FINANCIAL, which has a threshold row (2 food): awake.
    const leader = newTweak('Washington');
    leader.area = 'leader';
    leader.row = { existing: 'LEADER_WASHINGTON' };
    leader.lists = { Leader_Traits: { added: [{ TraitType: 'TRAIT_FINANCIAL' }] } };
    expect(dormantRuleAwake('EXTRA_YIELD', projectOf(leader))).toBe(true);
    // A change to TRAIT_FINANCIAL alone: no leader holds it, so still dormant.
    const trait = newTweak('Financial');
    trait.area = 'trait';
    trait.row = { existing: 'TRAIT_FINANCIAL' };
    trait.columns = { GreatGeneralRateModifier: 5 };
    expect(dormantRuleAwake('EXTRA_YIELD', projectOf(trait))).toBe(false);
    const t = rules({ EXTRA_YIELD: 2 });
    expect(said(projectOf(trait, t), t.id).map(([sev]) => sev)).toEqual(['warning']);
    expect(said(projectOf(leader, t), t.id)).toEqual([]);
  });

  it('a feature wakes the rules about damage and what a forest gives, and only by what each asks for', () => {
    const feature = (type: string, over: object) => Object.assign(newTweak(type), { area: 'feature' as const, row: { existing: type } }, over);
    expect(dormantRuleAwake('PATH_DAMAGE_WEIGHT', projectOf(feature('FEATURE_MARSH', { columns: { TurnDamage: 5 } })))).toBe(true);
    const gives = (type: string, YieldType: string) => projectOf(feature(type, { lists: { Feature_YieldChanges: { added: [{ YieldType, Yield: 1 }] } } }));
    expect(dormantRuleAwake('BUILDER_TASKING_PLOT_EVAL_MULTIPLIER_GOLD', gives('FEATURE_FOREST', 'YIELD_GOLD'))).toBe(true);
    expect(dormantRuleAwake('BUILDER_TASKING_PLOT_EVAL_MULTIPLIER_GOLD', gives('FEATURE_FOREST', 'YIELD_CULTURE'))).toBe(false);
    expect(dormantRuleAwake('BUILDER_TASKING_PLOT_EVAL_MULTIPLIER_GOLD', gives('FEATURE_JUNGLE', 'YIELD_GOLD'))).toBe(false);
  });

  it('forgiven unit unhappiness below 0 acts now: no warning, and the hint speaks of values above 0', () => {
    const t = rules({ FREE_UNIT_HAPPINESS: -500 });
    expect(said(projectOf(t), t.id)).toEqual([]);
    const above = rules({ FREE_UNIT_HAPPINESS: 500 });
    expect(said(projectOf(above), above.id).map(([sev]) => sev)).toEqual(['warning']);
    expect(dormantRuleNote('FREE_UNIT_HAPPINESS', projectOf())).toBe('Your mod has none yet.');
    const rule = BROWSE_RULES.find((r) => r.name === 'FREE_UNIT_HAPPINESS')!;
    expect(ruleHint(rule)).toContain('Above 0, it matters only once a unit of your mod causes unhappiness.');
  });

  it('the box keeps the two dormant sentences together, before the game’s value', () => {
    const rule = BROWSE_RULES.find((r) => r.name === 'CULTURE_BOMB_COOLDOWN')!;
    const hint = ruleHint(rule, { game: true, note: dormantRuleNote(rule.name, projectOf()) });
    expect(hintParts(hint).stays).toMatch(/It matters only once a unit of your mod has its own culture bomb\. Your mod has none yet\. Game value \d+\.$/);
  });

  it('a list row wakes the list rules: an ability’s yield threshold, a unit’s or a building’s extra technology', () => {
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Trait_ExtraYieldThresholds: { added: [{ YieldType: 'YIELD_FOOD', Yield: 3 }] } };
    expect(dormantRuleAwake('EXTRA_YIELD', projectOf(civ))).toBe(true);
    const unit = newUnit('Bard');
    unit.lists = { ...unit.lists, Unit_TechTypes: { added: [{ TechType: 'TECH_WRITING' }] } };
    expect(dormantRuleAwake('NUM_UNIT_AND_TECH_PREREQS', projectOf(unit))).toBe(true);
    const building = newBuilding('Hall');
    building.lists = { ...building.lists, Building_TechAndPrereqs: { added: [{ TechType: 'TECH_WRITING' }] } };
    expect(dormantRuleAwake('NUM_BUILDING_AND_TECH_PREREQS', projectOf(building))).toBe(true);
    expect(dormantRuleAwake('NUM_BUILDING_AND_TECH_PREREQS', projectOf(unit))).toBe(false);
  });
});
