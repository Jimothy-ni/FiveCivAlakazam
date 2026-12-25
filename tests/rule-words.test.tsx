// @vitest-environment jsdom
/**
 * The words of the global rules: one hand source (defineWords.ts RULE_WORDS; civ5data COMMON_DEFINES keeps
 * only the featured rules' headings and scale), the family templates of ruleTopics.ts, and a plain note on every rule the
 * game never uses, decided from defineReaders.generated.ts (tools/define-readers.mjs). Placement is
 * tests/rule-topics.test.ts's, not this file's.
 */
import { useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import { DB_DEFINES } from '../src/core/schema/civ5db.generated';
import { COMMON_DEFINES } from '../src/core/schema/civ5data';
import { DEFINE_READERS, DEFINES_READ_BY_DLL, DEFINES_READ_FOR_NOTHING } from '../src/core/schema/defineReaders.generated';
import { READER_NOTES, RULE_WORD_SOURCES, RULE_WORDS } from '../src/core/schema/defineWords';
import { BROWSE_RULES, isDivisorRule, ruleHint, ruleReader, ruleTitle, ruleTitleByName, searchRules, UNNAMED_DIVISORS } from '../src/core/schema/ruleTopics';
import { POST_DEFINE_NAMES } from '../src/core/schema/tweaks';
import { bannedIn } from '../src/core/vocabulary';
import { newProject } from '../src/core/factory';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { RuleBrowser } from '../src/renderer/src/RuleBrowser';
import { hintParts } from '../src/core/hintParts';
import { render, typeInto } from './support/renderer';

const byName = new Map(BROWSE_RULES.map((r) => [r.name, r]));
const rule = (name: string) => byName.get(name)!;
const common = new Set(COMMON_DEFINES.map((d) => d.name));

describe('who reads a rule', () => {
  it('holds each rule’s hand words in exactly one source file (the group files and the base list)', () => {
    const seen = new Map<string, string>();
    for (const [source, words] of Object.entries(RULE_WORD_SOURCES)) {
      for (const name of Object.keys(words)) {
        expect(seen.get(name), `${name} is in both ${seen.get(name)} and ${source}`).toBeUndefined();
        seen.set(name, source);
      }
    }
    expect(seen.size).toBe(Object.keys(RULE_WORDS).length);
  });

  it('classifies every rule of the game exactly once', () => {
    const classified = [...DEFINES_READ_BY_DLL, ...Object.keys(DEFINE_READERS)];
    expect(new Set(classified).size).toBe(classified.length);
    expect([...classified].sort()).toEqual(DB_DEFINES.map((d) => d.name).sort());
  });

  it('agrees with the research counts for the browsed rules', () => {
    const count = (reader: string) => BROWSE_RULES.filter((r) => DEFINE_READERS[r.name]?.reader === reader).length;
    expect(BROWSE_RULES.filter((r) => !DEFINE_READERS[r.name]).length).toBe(1439);
    expect([count('shippedDll'), count('mapScript'), count('screen'), count('fixed'), count('unused'), count('program'), count('none')])
      .toEqual([1, 4, 5, 12, 192, 1, 1]);
  });

  it('gives every rule the game does not use, or reads only on screens or map scripts, its note and title tag', () => {
    const missing: string[] = [];
    for (const r of BROWSE_RULES) {
      const reader = ruleReader(r.name);
      if (reader === 'dll' || reader === 'shippedDll') continue;
      const { note, tag } = READER_NOTES[reader];
      // What stays under the box ends with it; what the rule would do is behind "More".
      const { stays, tip } = hintParts(ruleHint(r));
      if (!stays.endsWith(hintParts(note).stays) || !tip.includes(hintParts(note).tip)) missing.push(`${r.name}: hint`);
      if (tag && !ruleTitle(r).endsWith(' ' + tag)) missing.push(`${r.name}: title`);
    }
    expect(missing).toEqual([]);
    expect(ruleHint(rule('NUM_CITY_PLOTS'))).toContain('the game replaces it when it loads');
    expect(ruleHint(rule('BASE_RESEARCH_RATE'))).toContain('The game never uses it, so changing it does nothing.');
    expect(ruleHint(rule('DOF_EXPIRATION_TIME'))).toContain('changes only what a screen shows');
    expect(ruleHint(rule('DOF_EXPIRATION_TIME'))).toContain('set on each game speed');
    expect(ruleHint(rule('LAKE_PLOT_RAND'))).toContain('For new maps only.');
  });

  it('words a rule the game reads for nothing as having no effect (a function nothing calls, a value nothing looks at)', () => {
    const browsed = Object.keys(DEFINES_READ_FOR_NOTHING).filter((name) => byName.has(name));
    expect(browsed).toContain('AI_HOMELAND_MAX_UPGRADE_MOVE_TURNS');
    expect(browsed.filter((name) => ruleReader(name) !== 'noEffect' || !ruleTitle(rule(name)).endsWith('(no effect)'))).toEqual([]);
  });

  it('never lets a hand title stand alone on a rule the game never uses', () => {
    // The hand titles of these rules once claimed an effect ("Starting research rate", "… duration in turns").
    for (const name of ['BASE_RESEARCH_RATE', 'LEAGUE_MEMBER_VOTES_FOR_HOST', 'LEAGUE_MEMBER_VOTES_PER_CITY_STATE_ALLY', 'MAX_INFLUENCE_FROM_MINOR_GIFTS',
      'LAND_UNITS_CAN_ATTACK_WATER_CITIES', 'NUM_CITY_PLOTS', 'DOF_EXPIRATION_TIME', 'DENUNCIATION_EXPIRATION_TIME', 'COMBAT_DAMAGE', 'NEW_HURRY_MODIFIER']) {
      expect(ruleTitle(rule(name)), name).toMatch(/\((no effect|fixed by the game|screens only)\)$/);
      expect(ruleTitle(rule(name)), name).not.toMatch(/starting|duration|allow/i);
    }
  });
});

describe('the hand words', () => {
  it('name only rules a mod can set, and hold the featured rules’ words too (one source)', () => {
    const names = new Set(BROWSE_RULES.map((r) => r.name));
    expect(Object.keys(RULE_WORDS).filter((n) => !names.has(n) || POST_DEFINE_NAMES.has(n))).toEqual([]);
    expect([...common].filter((n) => !RULE_WORDS[n]?.title || !RULE_WORDS[n]?.hint)).toEqual([]);
    expect(COMMON_DEFINES.some((d) => 'label' in d || 'hint' in d)).toBe(false);
  });

  it('give the whole hint a box shows, from one place: the rule’s words, then the game’s value', () => {
    expect(hintParts(ruleHint(rule('PLOT_UNIT_LIMIT'), { game: true })).stays).toMatch(/At least 1\. Game value 1\.$/);
    // The words by hand leave the game's value to this one place, so none is told twice.
    expect(Object.entries(RULE_WORDS).filter(([, w]) => /(?:^|\s)The game uses [−\-\d.]+\.(?:\s|$)/.test(w.hint ?? '')).map(([name]) => name)).toEqual([]);
    // A featured rule's value in its box's scale (city strength in whole points).
    expect(ruleHint(rule('CITY_STRENGTH_DEFAULT'), { game: true })).toContain('Game value 8.');
    // Said once: not "For example, 8. Game value 8.".
    expect(ruleHint(rule('CITY_STRENGTH_DEFAULT'), { game: true }).match(/\b8\b/g)).toHaveLength(1);
    // A withdraw chance counts a slow attacker too (CvUnit.cpp 19997-20001).
    expect(ruleHint(rule('WITHDRAW_MOD_ENEMY_MOVES'))).toMatch(/taken away for each move below 2: an attacker with 1 move counts as −1/);
  });

  it('say "at least 1" (or more) on every divisor, and word the opinion caps by hand, not by the weights’ sign', () => {
    // Not an unused divisor, nor one the game guards (GUARDED_DIVISORS): those are not divided by when 0.
    const divisors = BROWSE_RULES.filter((r) => /_(DIVISOR|DENOMINATOR)$/.test(r.name) && !['WAR_QUEST_UNITS_TO_KILL_DIVISOR', 'INTERNATIONAL_TRADE_CITY_GPT_DIVISOR'].includes(r.name));
    expect(divisors.length).toBe(17);
    expect(divisors.filter((r) => !/At least [1-9]\d*(?::|\.[^]*Why not less:) the game divides by it/.test(ruleHint(r))).map((r) => r.name)).toEqual([]);
    for (const name of ['OPINION_WEIGHT_ASSIST_MAX', 'OPINION_WEIGHT_TRADE_MAX', 'OPINION_WEIGHT_COMMON_FOE_MAX']) {
      expect(ruleHint(rule(name)), name).not.toContain('Positive makes the leader like you less');
      expect(ruleHint(rule(name)), name).toMatch(/^A cap/);
    }
    // A divisor whose game name does not say so (ruleTopics.ts UNNAMED_DIVISORS; CvMilitaryAI.cpp 1565).
    expect(ruleHint(rule('AI_MILITARY_BARBARIANS_FOR_MINOR_THREAT')).match(/At least 1: the game divides by it\./g)).toHaveLength(1);
    // Every unguarded divisor, 17 named so and 15 not (the 8 opinion and deal
    // divisors of Diplomacy, the barbarian threat, the two "at least 2" rules, and a unit's and a
    // city's hit points, missionary pressure and weeks per month), then the two the game adds to or shares out first:
    // armies compared, and the pressure of a city without a religion.
    expect(BROWSE_RULES.filter((r) => isDivisorRule(r.name)).length).toBe(34);
    // A hand hint never says a rule is divided by unless validation refuses its 0: the words come
    // from DIVISOR_LIMITS, so a hint cannot promise a refusal that does not exist.
    expect(Object.entries(RULE_WORDS).filter(([name, w]) => /\bnever 0\b|divides by it/i.test(w.hint ?? '') && !isDivisorRule(name)).map(([name]) => name)).toEqual([]);
    for (const name of ['MAX_HIT_POINTS', 'MAX_CITY_HIT_POINTS', 'RELIGION_MISSIONARY_PRESSURE_MULTIPLIER', 'WEEKS_PER_MONTHS']) expect(isDivisorRule(name), name).toBe(true);
    expect(ruleHint(rule('WEEKS_PER_MONTHS'))).toContain('At least 1: the game divides by it.');
    expect([...UNNAMED_DIVISORS.keys()].filter((name) => !isDivisorRule(name))).toEqual([]);
    // Each says it once, from the one source (DIVISOR_LIMITS), never also in its hand hint.
    for (const r of BROWSE_RULES.filter((b) => isDivisorRule(b.name))) {
      expect(ruleHint(r).match(/At least \d+(?::|\.[^]*Why not less:) the game divides by it/g), r.name).toHaveLength(1);
      expect(RULE_WORDS[r.name]?.hint ?? '', r.name).not.toMatch(/Never 0|At least \d+: the game divides/);
    }
    expect(ruleHint(rule('SETTLER_EVALUATION_DISTANCE'))).toMatch(/At least 2\.\n[^]*Why not less: the game divides by it, after adding 1 for every 20 turns and taking two thirds/);
    expect(ruleHint(rule('PROGRESS_POPUP_TURN_FREQUENCY'))).toMatch(/At least 2\.[^]*Why not less: the game divides by it, after the game speed adjustment, and 1 becomes 0 at Quick speed\./);
    // A division of decimals: 0 breaks unit upkeep, it does not stop the game (CvTreasury.cpp 569, 633).
    expect(ruleHint(rule('UNIT_MAINTENANCE_GAME_EXPONENT_DIVISOR'))).toMatch(/At least 1\.[^]*Why not less: the game divides by it, and 0 breaks unit upkeep/);
    expect(ruleHint(rule('RIVER_EXTRA_MOVEMENT'))).toContain('crossing a river ends the move');
    expect(ruleTitle(rule('UNIT_VISIBILITY_RANGE'))).toBe('How far sight is rechecked when a tile changes (tiles) (no effect)');
  });

  it('keep hand titles short, in sentence case', () => {
    const hand = BROWSE_RULES.filter((r) => common.has(r.name) || RULE_WORDS[r.name]?.title);
    expect(hand.length).toBeGreaterThan(100);
    expect(hand.filter((r) => ruleTitle(r).length >= 70).map(ruleTitle)).toEqual([]);
    expect(hand.filter((r) => !/^[A-Z0-9-]/.test(ruleTitle(r)) || / [A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+/.test(ruleTitle(r).replace(/Great (General|Person|Prophet)|World (Congress|Wonder|Builder)|National Wonder|One City Challenge|We Love the King Day/g, ''))).map(ruleTitle)).toEqual([]);
  });

  it('leave no title with "times 100", a bare "divisor" or a game abbreviation', () => {
    const bad = BROWSE_RULES.map(ruleTitle).filter((t) => /times 100|\bdivisor\b/i.test(t) || /\b[A-Z]{2,}\b/.test(t));
    expect(bad).toEqual([]);
  });

  it('use the beginner words in every title and hint they make', () => {
    const offenders = BROWSE_RULES.flatMap((r) => [ruleTitle(r), ruleHint(r)]).filter((t) => bannedIn(t).length);
    expect(offenders).toEqual([]);
    for (const { note, tag } of Object.values(READER_NOTES)) expect(bannedIn(note + ' ' + (tag ?? ''))).toEqual([]);
    // No code file or function in a visible hint (the citations stay in defineWords.ts's comments).
    expect(BROWSE_RULES.map((r) => ruleHint(r)).filter((h) => /\.(cpp|h|lua|md)\b|\bCv\w+/.test(h))).toEqual([]);
  });

  it('apply the family templates to every rule that fits', () => {
    // (The three *_MAX caps are not weights: worded by hand, below.)
    const weights = BROWSE_RULES.filter((r) => /^OPINION_WEIGHT_/.test(r.name) && !/TURNS|_MAX$/.test(r.name));
    expect(weights.length).toBeGreaterThan(90);
    expect(weights.filter((r) => !ruleHint(r).includes('Positive makes the leader like you less'))).toEqual([]);
    // The turn counts are worded by hand: each starts with "Turns" and says which count it is.
    expect(BROWSE_RULES.filter((r) => /^OPINION_WEIGHT_.*TURNS/.test(r.name)).map(ruleTitle).filter((t) => !/^Turns .*\b(remembered|forgiven|counts as recent)\b/.test(t))).toEqual([]);
    const rounding = BROWSE_RULES.filter((r) => /_(VISIBLE_(.+_)?|APPEARANCE_)DIVISOR$/.test(r.name));
    expect(rounding.map(ruleTitle).filter((t) => !/^Round .+ down to a multiple of$/.test(t))).toEqual([]);
    expect(ruleTitle(rule('OPINION_THRESHOLD_FAVORABLE'))).toBe('Opinion score below which a leader sees you as favourable (points)');
    expect(ruleHint(rule('OPINION_THRESHOLD_FAVORABLE'))).toContain('Lower scores are friendlier');
    expect(ruleHint(rule('INITIAL_GOLD_PER_UNIT_TIMES_100'))).toContain('In hundredths');
  });

  it('say what the code does for the checked sample', () => {
    expect(ruleTitle(rule('MAX_EXPERIENCE_PER_COMBAT'))).toBe('Experience of units gifted by city-states');
    expect(ruleTitle(rule('MIN_CITY_RANGE'))).toBe('No new city within this many tiles of another');
    expect(ruleHint(rule('MIN_CITY_RANGE'))).toContain('Across water the limit is one tile less');
    expect(ruleHint(rule('UNIT_VISIBILITY_RANGE'))).toContain('Not how far units see');
    expect(ruleHint(rule('MIN_CIV_STARTING_DISTANCE'))).toContain('World Builder');
    expect(ruleHint(rule('MAX_WORLD_WONDERS_PER_CITY'))).toContain('-1: no limit');
    expect(ruleTitle(rule('WEEKS_PER_MONTHS'))).toBe('Weeks per month');
  });

  it('reach the preview: "What this mod does" names a rule by the same title', () => {
    expect(ruleTitleByName('BASE_RESEARCH_RATE')).toBe(ruleTitle(rule('BASE_RESEARCH_RATE')));
    expect(ruleTitleByName('MIN_CITY_RANGE')).toBe('No new city within this many tiles of another');
  });
});

describe('War and peace and Computer players', () => {
  it('say what the code does where the game name misleads', () => {
    // Peace terms, not whether to make peace (CvDiplomacyAI.cpp 5084-5243; CvDealAI.cpp 3294-3341).
    expect(ruleTitle(rule('PEACE_WILLINGNESS_ACCEPT_THRESHOLD_UN_SURRENDER'))).toMatch(/^Peace demand score/);
    // The interval test is backwards (CvCitySpecializationAI.cpp 345).
    expect(ruleHint(rule('AI_CITY_SPECIALIZATION_REEVALUATION_INTERVAL'))).toContain('backwards');
    // Only barbarians use the battle-move randomness (CvTacticalAI.cpp 1281).
    expect(ruleTitle(rule('AI_TACTICAL_MOVE_PRIORITY_RANDOMNESS'))).toMatch(/barbarians/);
    // Read, but by nothing that runs (CvAIOperation.cpp 112; CvHomelandAI.cpp 55).
    for (const name of ['AI_OPERATIONAL_MAX_RECRUIT_TURNS_DEFAULT', 'AI_HOMELAND_MOVE_PRIORITY_RANDOMNESS']) expect(ruleReader(name), name).toBe('noEffect');
  });
});

it('shows a rule the game never uses with its new title and note, found by search', async () => {
  expect(searchRules('base research rate')?.[0]?.name).toBe('BASE_RESEARCH_RATE');
  expect(searchRules('extra votes for the host')?.[0]?.name).toBe('LEAGUE_MEMBER_VOTES_FOR_HOST');
  const project = newProject('Words', 'Player');
  function Loaded() {
    const { dispatch } = useAppState();
    useEffect(() => { dispatch({ type: 'loadProject', projectDir: '/demo', project }); }, [dispatch]);
    return <RuleBrowser />;
  }
  const browser = await render(<StateProvider><Loaded /></StateProvider>);
  await typeInto(browser.querySelector<HTMLInputElement>('[data-field="ext.ruleFilter"] input')!, 'base research rate');
  const box = browser.querySelector('[data-rule="BASE_RESEARCH_RATE"]')!;
  expect(box.textContent).toContain('Base research rate (no effect)');
  expect(box.textContent).toContain('The game never uses it, so changing it does nothing.');
  // The empty box says the game's value; the line under it, once the box says another.
  const input = box.querySelector('input')!;
  expect(input.placeholder).toBe('Keep (1)');
  expect(box.textContent).not.toContain('Game value');
  await typeInto(input, '2');
  expect(box.textContent).toContain('Game value 1.');
  await typeInto(input, '');
  expect(box.textContent).not.toContain('Game value');
});
