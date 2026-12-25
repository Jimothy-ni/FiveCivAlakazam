/**
 * "Add to your mod" search: the kinds to create or change come before the rules, a rule
 * that changes nothing a step later, a change area is found by what players call its rows, and a setting of an item is
 * found by its label ("Civilization → City look"), opening its kind's chooser.
 */
import { describe, expect, it } from 'vitest';
import { newCivilization } from '../src/core/factory';
import type { ModComponent } from '../src/core/types';
import { CHANGE_AREAS, CREATE_CHOICES, searchAdd } from '../src/renderer/src/addChoices';
import { COMPONENT_KINDS, kindNoun } from '../src/core/registry';
import { aOrAn } from '../src/core/format';
import { PLAYER_RULE_GROUPS, searchRulesRanked } from '../src/core/schema/ruleTopics';

const top = (q: string, n = 12) => searchAdd(q, [], false).slice(0, n).map((r) => r.words);
const all = (q: string) => searchAdd(q, [], false);

describe('the Add search', () => {
  it('puts its lines together without a doubled word or a wrong “a” or “an”, for every kind', () => {
    const lines = new Set([
      ...CREATE_CHOICES.map((c) => c.title),
      ...CHANGE_AREAS.flatMap((a) => [a.label, a.noun, a.areaLabel]).flatMap((q) => all(q)).filter((r) => !('rule' in r.act)).map((r) => r.words),
      ...COMPONENT_KINDS.flatMap((k) => [`Create a new ${kindNoun(k)}`, `Make a new ${kindNoun(k)} from this`]),
    ]);
    expect(lines).toContain('Change a game speed…');
    expect(lines).toContain('Change a game option…');
    for (const a of CHANGE_AREAS) expect(lines, a.target).toContain(`Change a ${a.noun.startsWith('game ') ? '' : 'game '}${a.noun}…`);
    const wrong = [...lines].filter((w) => /\b(\w{2,}) \1\b/i.test(w)
      || [...w.matchAll(/\b(an?) ([\w-]+)/g)].some((m) => m[1] !== aOrAn(m[2]!)));
    expect(wrong).toEqual([]);
  });

  it('“city-state”: the kinds of city-state and the influence levels before any rule', () => {
    const shown = top('city-state');
    expect(shown.slice(0, 2)).toEqual(['Create a city-state', 'Change a game city-state…']);
    expect(shown).toContain('Change a game kind of city-state…');
    expect(shown).toContain('Change a game influence level…');
    expect(shown.some((w) => w.startsWith('Set the rule'))).toBe(false);
  });

  it('“unique unit”: one for each civilization of this mod, before the game’s civilizations; with none, the civilization first', () => {
    const civ = { ...newCivilization('Frisia') } as ModComponent;
    for (const q of ['unique unit', 'unique units', 'a unique unit']) {
      const found = searchAdd(q, [civ], false);
      expect(found[0], q).toMatchObject({ words: 'Create a unique unit for Frisia', act: { unique: { kind: 'unit', civilization: civ.id } } });
    }
    expect(searchAdd('unique building', [civ], false)[0]!.words).toBe('Create a unique building for Frisia');
    expect(all('unique unit')[0]).toMatchObject({ words: 'Create a civilization to have a unique unit', act: { create: { goal: 'civilization' } } });
    // The game civilizations' own list says where it leads.
    expect(all('unique unit').find((r) => r.words === 'Civilization → Unique units')?.note).toBe('On one of the game’s own: you choose which civilization to change.');
    // "unit" alone is not about a civilization's.
    expect(searchAdd('unit', [civ], false)[0]!.words).toBe('Create a unit');
  });

  it('“AI …” finds what the labels call computer players', () => {
    const labels = (q: string) => all(q).map((r) => r.words).join('\n');
    expect(labels('AI unit cost')).toContain('Computer players’ unit cost (%)');
    expect(labels('computer players’ unit cost')).toContain('Computer players’ unit cost (%)');
  });

  it('“new unit”, “add a building”: the thing itself first, not what only mentions the words', () => {
    expect(top('new unit')[0]).toBe('Create a unit');
    expect(top('add a building')[0]).toBe('Create a building');
    expect(top('my own religion')[0]).toBe('Create a religion');
    // A name that starts with "New" is still found by it.
    expect(top('new deal')[0]).toMatch(/New Deal/);
  });

  it('a game item is found by the name the game shows and by another players know it by', () => {
    for (const q of ['Water Mill', 'watermill']) expect(top(q)[0], q).toBe('Change the game’s Water Mill (Building or wonder)');
    for (const q of ['National Treasury', 'East India Company']) expect(top(q), q).toContain('Change the game’s East India Company (Building or wonder)');
    for (const q of ['Patriotic War', 'Nationalism']) expect(top(q), q).toContain('Change the game’s Patriotic War (Unit promotion)');
    for (const q of ['Bonus vs Mounted (50)', 'anti-mounted']) expect(top(q), q).toContain('Change the game’s Bonus vs Mounted (50) (Unit promotion)');
    // Clearer words than the game's are kept; the game's own find them.
    expect(all('Permanent War or Peace').map((r) => r.words)).toContain('Change the game’s No changing war or peace (Game option)');
  });

  it('a number at the end of a promotion’s name stays in it: it tells two apart', () => {
    expect(top('bonus vs cities')).toEqual(expect.arrayContaining(['Change the game’s Bonus vs Cities (200) (Unit promotion)', 'Change the game’s Bonus vs Cities (300) (Unit promotion)']));
  });

  it('“flavor” and “goal”: the goal for computer players first', () => {
    expect(top('flavor')[0]).toBe('Create a goal for computer players');
    expect(top('goal')[0]).toBe('Create a goal for computer players');
    // A rule that changes nothing ("War goal … (no effect)") is not offered.
    expect(all('goal').filter((r) => r.words.startsWith('Set the rule') && r.words.includes('(no effect)'))).toEqual([]);
  });

  it('“museum”: the Great Work slots are found by what players call them', () => {
    expect(top('museum')).toContain('Change a game Great Work slot…');
    expect(all('opera').map((r) => r.words)).toContain('Change a game Great Work slot…');
    expect(all('banner').map((r) => r.words)).toContain('Change a game kind of city-state…');
  });

  it('“meltdown”: the hidden box is not offered (a meltdown crashes the game)', () => {
    expect(all('meltdown').map((r) => r.words)).toEqual([]);
  });

  it('“city look”: a setting of an item, by its label, opening its kind’s chooser', () => {
    const found = all('city look');
    expect(found.slice(0, 2).map((r) => r.words).sort()).toEqual(['City-state → City look', 'Civilization → City look']);
    // Every setting opens a chooser; a use under Maps and media found by its keywords ("a building's own look
    // in the city") comes after them.
    const settings = found.filter((r) => r.key.startsWith('setting:'));
    expect(settings.length).toBeGreaterThanOrEqual(2);
    expect(settings.every((r) => 'change' in r.act || 'create' in r.act)).toBe(true);
    expect(found.filter((r) => !r.key.startsWith('setting:')).every((r) => 'media' in r.act && r.rank > settings[0]!.rank)).toBe(true);
  });

  it('a new item’s setting a change does not have opens the new item, not the change chooser', () => {
    // A new civilization's leader sound in diplomacy: a change has it on a game leader, not on a game civilization.
    const civ = all('background sound in diplomacy').find((r) => r.words === 'New civilization → Background sound in diplomacy');
    expect(civ && 'create' in civ.act && civ.act.create.goal).toBe('civilization');
    const leader = all('background sound in diplomacy').find((r) => r.key.startsWith('setting:') && 'change' in r.act && r.act.change.target === 'leader');
    expect(leader).toBeTruthy();
  });

  it('a rule that changes nothing is offered only to a search for its whole title or game name, a step after live ones', () => {
    // "goal" found 30 war-goal rules that do nothing: none is offered now.
    expect(all('goal').filter((r) => r.words.includes('(no effect)'))).toEqual([]);
    expect(all('research rate').filter((r) => r.words.includes('(no effect)'))).toEqual([]);
    const byTitle = all('base research rate').filter((r) => r.key === 'rule:BASE_RESEARCH_RATE');
    expect(byTitle.map((r) => r.words)).toEqual(['Set the rule: Base research rate (no effect)']);
    expect(all('BASE_RESEARCH_RATE').some((r) => r.key === 'rule:BASE_RESEARCH_RATE')).toBe(true);
    const live = all('base research rate').filter((r) => r.key.startsWith('rule:') && r.key !== 'rule:BASE_RESEARCH_RATE');
    expect(live.filter((r) => r.rank < 3.6).every((r) => r.rank < byTitle[0]!.rank)).toBe(true);
    // A title that is the whole search still comes first.
    expect(all('golden age length')[0]?.words).toBe('Set the rule: Golden age length');
  });

  it('a setting that creates a new item says so, and comes after the kinds and Maps and media', () => {
    // "music": the whole label of a new era's Music, but it must not lead the list.
    const music = all('music');
    expect('create' in music[0]!.act && music[0]!.key.startsWith('setting:')).toBe(false);
    const era = music.find((r) => r.words === 'New era → Music')!;
    expect(era && 'create' in era.act && era.act.create.goal).toBe('era');
    expect(era.rank).toBeGreaterThanOrEqual(4.5);
    const media = music.filter((r) => 'media' in r.act || 'item' in r.act || r.key.startsWith('create:') || r.key.startsWith('change:'));
    expect(media.length).toBeGreaterThan(0);
    expect(media.every((r) => r.rank < era.rank)).toBe(true);
    expect(all('great people rate').map((r) => r.words)).toContain('New civilization → Great People rate (%)');
    // Every setting result that creates an item starts "New "; every one that opens a change does not.
    const settings = ['music', 'description', 'help text', 'great', 'quote'].flatMap(all).filter((r) => r.key.startsWith('setting:'));
    expect(settings.filter((r) => 'create' in r.act).every((r) => r.words.startsWith('New ') && r.rank >= 4.5)).toBe(true);
    expect(settings.filter((r) => 'change' in r.act).some((r) => r.words.startsWith('New '))).toBe(false);
    expect(all('description').some((r) => r.words === 'New World Congress resolution → Description')).toBe(true);
  });

  it('a rule found only by its hint ranks below one found by its title, game name or search words', () => {
    // On the Game rules page: "city look" finds war rules only because their hints say "a city" and "looks".
    const hits = searchRulesRanked('city look')!;
    expect(hits.find((h) => h.rule.name === 'TARGET_IMPOSSIBLE_THRESHOLD')?.viaHint).toBe(true);
    // A word matches the start of a word: "look" is not in "onlookers" (WAR_DAMAGE_LEVEL_UNINVOLVED_CITY_POP_MULTIPLIER).
    expect(hits.some((h) => h.rule.name === 'WAR_DAMAGE_LEVEL_UNINVOLVED_CITY_POP_MULTIPLIER')).toBe(false);
    // For any search, among the rules that change the game, every one found without its hint comes first.
    for (const q of ['city look', 'promotion', 'friendship turns', 'gold', 'happiness', 'war', 'culture', 'faith', 'spy']) {
      const live = searchRulesRanked(q)!.filter((h) => h.rank < 10);
      const firstHint = live.findIndex((h) => h.viaHint);
      if (firstHint >= 0) expect(live.slice(firstHint).filter((h) => !h.viaHint && h.rank <= 2), q).toEqual([]);
    }
    // In the Add search, which shows titles alone, a rule found only by its hint is not offered at all.
    expect(all('city look').some((r) => r.key === 'rule:TARGET_IMPOSSIBLE_THRESHOLD')).toBe(false);
    expect(all('war target').some((r) => r.key === 'rule:TARGET_IMPOSSIBLE_THRESHOLD')).toBe(true);
  });

  it('a rule found by its goal’s title is not counted as found by its hint', () => {
    const rules = (q: string) => all(q).filter((r) => r.key.startsWith('rule:')).map((r) => r.key.slice(5));
    // "Manage happiness" holds the unhappiness penalties: found without the hint, so the Add search offers them.
    expect(rules('happiness')).toEqual(expect.arrayContaining(['VERY_UNHAPPY_COMBAT_PENALTY_PER_UNHAPPY', 'VERY_UNHAPPY_GOLD_PENALTY_PER_UNHAPPY',
      'VERY_UNHAPPY_PRODUCTION_PENALTY_PER_UNHAPPY', 'UNHAPPY_GROWTH_PENALTY']));
    expect(searchRulesRanked('experience')!.find((h) => h.rule.name === 'GREAT_GENERALS_THRESHOLD')?.viaHint).toBe(false);
    expect(rules('experience')).toContain('GREAT_GENERALS_THRESHOLD');
    expect(rules('city-state influence')).toEqual(expect.arrayContaining(['MINOR_CIV_AGGRESSOR_THRESHOLD', 'PERMANENT_WAR_AGGRESSOR_CHANCE']));
  });

  it('a plural finds what its singular does, on both surfaces', () => {
    const page = (q: string) => searchRulesRanked(q)!.map((h) => h.rule.name).sort();
    const add = (q: string) => all(q).filter((r) => r.key.startsWith('rule:')).map((r) => r.key).sort();
    for (const [plural, one] of [['trade routes', 'trade route'], ['settlers', 'settler'], ['great generals', 'great general'], ['wonders', 'wonder'], ['policies', 'policy'], ['spies', 'spy']]) {
      expect(page(plural!).length, plural).toBeGreaterThan(0);
      expect(page(plural!), plural).toEqual(page(one!));
      expect(add(plural!), plural).toEqual(add(one!));
    }
  });

  it('ties on the Game rules page go to A few to start with, then the player’s groups, then the name', () => {
    const first = searchRulesRanked('happiness')![0]!.rule;
    expect((PLAYER_RULE_GROUPS as readonly string[]).includes(first.topic?.group ?? '')).toBe(true);
  });
});
