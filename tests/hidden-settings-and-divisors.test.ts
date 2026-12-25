/**
 * Settings hidden because they crash the game or do nothing, loops, and divisors, each read in the game's code
 * (docs/reference/game-code/other-settings.md). The placement rule, the Requirements line, the leader's promotion and
 * the picture editors have their own files (technology-place-rule, other-settings, slots-influence-and-goals-editors).
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newBuilding, newCityState, newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { allSettings } from '../src/core/settings';
import { areaSpec } from '../src/core/schema/areas';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { TABLE_FIELDS } from '../src/core/schema/tableFields';
import { ADVANCED_START_WHY, MELTDOWN_WHY } from '../src/core/schema/gameLimits';
import { fieldLabel } from '../src/core/schema/fieldLabels';
import { columnLabel } from '../src/core/schema/tableFields';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Review', 'Test');
  p.components.push(...components);
  return p;
};
const issues = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const errors = (p: ModProject, id: string) => issues(p, id).filter((i) => i.severity === 'error');
let n = 0;
const change = (area: TweakTarget, existing: string, f: (t: TweakComponent) => void = () => {}): TweakComponent => {
  const t = newTweak(`Change ${++n}`);
  t.area = area;
  t.row = { existing };
  f(t);
  return t;
};
const offered = (table: string, column: string) => allSettings().filter((s) => s.table === table && s.column === column).map((s) => s.id);

describe('a building’s meltdown chance is hidden: a meltdown crashes the game', () => {
  it('has no box, new or changed, and says why', () => {
    expect(offered('Buildings', 'NukeExplosionRand')).toEqual([]);
    expect(areaSpec('building', 'new').columns).not.toContain('NukeExplosionRand');
    expect(areaSpec('building', 'existing').columns).not.toContain('NukeExplosionRand');
    expect(TABLE_FIELDS.Buildings!.hidden!.find((h) => h.column === 'NukeExplosionRand')?.reason).toBe(MELTDOWN_WHY);
    expect(tweakTargetInfo('building').hidden.find((h) => h.column === 'NukeExplosionRand')?.reason).toBe(MELTDOWN_WHY);
    expect(MELTDOWN_WHY).toMatch(/^A meltdown crashes the game \(game code bug\)/);
  });

  it('a value kept from before is an error on its column, new and changed; 0 is none', () => {
    const t = change('building', 'BUILDING_LIBRARY', (x) => (x.columns = { NukeExplosionRand: 20 }));
    const b = { ...newBuilding('Reactor'), columns: { ...newBuilding('Reactor').columns, NukeExplosionRand: 50 } };
    for (const c of [t, b]) {
      const e = errors(projectOf(c), c.id).filter((i) => i.field === 'NukeExplosionRand');
      expect(e.map((i) => i.message).join('\n')).toMatch(/no mod may set it: A meltdown crashes the game/);
    }
    const off = change('building', 'BUILDING_LIBRARY', (x) => (x.columns = { NukeExplosionRand: 0 }));
    expect(errors(projectOf(off), off.id)).toEqual([]);
  });

  it('is named in words, “Meltdown chance”, not machine words', () => {
    const t = change('building', 'BUILDING_NUCLEAR_PLANT', (x) => (x.columns = { NukeExplosionRand: 10 }));
    expect(errors(projectOf(t), t.id).map((i) => i.message).join('\n')).toContain('“Meltdown chance” (Modders: NukeExplosionRand) is set, but no mod may set it');
    expect(columnLabel('Buildings', 'NukeExplosionRand')).toBe('Meltdown chance');
  });
});

describe('Advanced Start: both prices hidden with one reason', () => {
  it('a technology’s price and a map size’s points share the reason', () => {
    expect(offered('Technologies', 'AdvancedStartCost')).toEqual([]);
    expect(TABLE_FIELDS.Technologies!.hidden!.find((h) => h.column === 'AdvancedStartCost')?.reason).toContain(ADVANCED_START_WHY);
    expect(tweakTargetInfo('technology').hidden.find((h) => h.column === 'AdvancedStartCost')?.reason).toContain(ADVANCED_START_WHY);
    expect(tweakTargetInfo('worldSize').hidden.find((h) => h.column === 'AdvancedStartPointsMod')?.reason).toContain(ADVANCED_START_WHY);
  });

  it('the influence marker’s hint reads with its commas', async () => {
    const { columnWords } = await import('../src/core/schema/tableFields');
    expect(columnWords('MinorCivTraits_Status', 'StatusMeterIconAtlasIndex')?.spec.hint).toContain('At exactly no influence, the grey one shows, whatever is set here.');
  });

  it('a stored value is a warning: harmless, but it does nothing', () => {
    const tech = change('technology', 'TECH_WRITING', (x) => (x.columns = { AdvancedStartCost: 10 }));
    const world = change('worldSize', 'WORLDSIZE_SMALL', (x) => (x.columns = { AdvancedStartPointsMod: 120 }));
    for (const [c, col] of [[tech, 'AdvancedStartCost'], [world, 'AdvancedStartPointsMod']] as const) {
      const said = issues(projectOf(c), c.id).filter((i) => i.field === col);
      expect(said.map((i) => i.severity), col).toEqual(['warning']);
      expect(said[0]!.message, col).toMatch(new RegExp(`\\(Modders: ${col}\\) does nothing in the game: A Brave New World game never gives Advanced Start points`));
    }
    expect(issues(projectOf(tech), tech.id).find((i) => i.field === 'AdvancedStartCost')!.message).toContain('“Advanced Start price”');
  });
});

describe('“Stops once this can be built” loops (CvPlayer.cpp 7029-7039 recurses without a guard)', () => {
  const stop = (type: string, to: string) => change('building', type, (x) => (x.columns = { ReplacementBuildingClass: to }));

  it('its own kind is the same endless check, worded so', () => {
    const t = stop('BUILDING_LIBRARY', 'BUILDINGCLASS_LIBRARY');
    const e = errors(projectOf(t), t.id);
    expect(e.map((i) => [i.field, i.message])).toEqual([[`ReplacementBuildingClass`, expect.stringMatching(/names its own kind of building: the game’s check whether it can be built asks the same question again without end, and the game crashes/)]]);
  });

  it('a loop of two, and of three, through the game’s buildings is an error on each stop', () => {
    const a = stop('BUILDING_LIBRARY', 'BUILDINGCLASS_UNIVERSITY');
    const b = stop('BUILDING_UNIVERSITY', 'BUILDINGCLASS_LIBRARY');
    const p2 = projectOf(a, b);
    for (const c of [a, b]) expect(errors(p2, c.id).map((i) => i.message).join('\n')).toMatch(/closes a loop \((Library|University) stops once/);
    const x = stop('BUILDING_LIBRARY', 'BUILDINGCLASS_UNIVERSITY');
    const y = stop('BUILDING_UNIVERSITY', 'BUILDINGCLASS_PUBLIC_SCHOOL');
    const z = stop('BUILDING_PUBLIC_SCHOOL', 'BUILDINGCLASS_LIBRARY');
    const p3 = projectOf(x, y, z);
    expect(errors(p3, x.id).map((i) => i.message).join('\n')).toContain('Library stops once University can be built, University once Public School can be built, Public School once Library can be built');
    // A chain that does not come back is fine.
    const open = projectOf(stop('BUILDING_LIBRARY', 'BUILDINGCLASS_UNIVERSITY'), stop('BUILDING_UNIVERSITY', 'BUILDINGCLASS_PUBLIC_SCHOOL'));
    expect(validateProject(open).filter((i) => /closes a loop/.test(i.message))).toEqual([]);
  });

  it('a loop through a mod building and a game one', () => {
    const own = newBuilding('Study Hall');
    const p = projectOf(own);
    const ownClass = `BUILDINGCLASS_${(p.properties.typePrefix ?? '').toUpperCase()}${p.properties.typePrefix ? '_' : ''}STUDY_HALL`;
    own.columns = { ...own.columns, ReplacementBuildingClass: 'BUILDINGCLASS_LIBRARY' };
    p.components.push(stop('BUILDING_LIBRARY', ownClass));
    expect(errors(p, own.id).map((i) => i.message).join('\n')).toMatch(/closes a loop \(Study Hall stops once Library can be built, Library once Study Hall can be built\)/);
  });

  it('each civilization follows its own building of each class: China’s Paper Maker and Siam’s Wat make no loop (CvPlayer.cpp 7030-7039)', () => {
    // China's Library is the Paper Maker; Siam's University is the Wat. No civilization has both.
    const p = projectOf(stop('BUILDING_PAPER_MAKER', 'BUILDINGCLASS_UNIVERSITY'), stop('BUILDING_WAT', 'BUILDINGCLASS_LIBRARY'));
    expect(validateProject(p).filter((i) => /closes a loop/.test(i.message))).toEqual([]);
  });

  it('a loop through a unique building is caught for its civilization, by the buildings’ names', () => {
    const a = stop('BUILDING_PAPER_MAKER', 'BUILDINGCLASS_UNIVERSITY');
    const b = stop('BUILDING_UNIVERSITY', 'BUILDINGCLASS_LIBRARY');
    const p = projectOf(a, b);
    expect(errors(p, a.id).map((i) => i.message).join('\n')).toContain('closes a loop for China (Paper Maker stops once University can be built, University once Paper Maker can be built)');
    expect(errors(p, b.id).map((i) => i.message).join('\n')).toContain('closes a loop for China (University stops once Paper Maker can be built, Paper Maker once University can be built)');
  });

  it('a new civilization’s unique building takes part in its loop alone', async () => {
    const { newCivilization } = await import('../src/core/factory');
    const civ = newCivilization('Atlantis');
    const hall = newBuilding('Sea Hall');
    hall.row = { ...hall.row, new: 'BUILDING_LIBRARY' };
    hall.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    hall.columns = { ...hall.columns, ReplacementBuildingClass: 'BUILDINGCLASS_UNIVERSITY' };
    const p = projectOf(civ, hall, stop('BUILDING_UNIVERSITY', 'BUILDINGCLASS_LIBRARY'));
    expect(errors(p, hall.id).map((i) => i.message).join('\n')).toContain('closes a loop for Atlantis (Sea Hall stops once University can be built, University once Sea Hall can be built)');
    // Without the civilization's University stopping at Library, no loop.
    const q = projectOf(civ, hall);
    expect(validateProject(q).filter((i) => /closes a loop/.test(i.message))).toEqual([]);
  });

  it('the hint says the check is the player’s, so a city that cannot build the other can then build neither', () => {
    const hint = TABLE_FIELDS.Buildings!.groups.flatMap((g) => g.texts ?? []).find((t) => t.column === 'ReplacementBuildingClass')!.hint!;
    expect(hint).toMatch(/can no longer start this one in any city/);
    expect(hint).toMatch(/neither/);
  });
});

describe('one error for a mix of a pick of several columns', () => {
  it('“Can be played” half set: one error, with the game’s reason', () => {
    const t = change('civilization', 'CIVILIZATION_MONGOL', (x) => (x.columns = { Playable: 0 }));
    const e = errors(projectOf(t), t.id);
    expect(e.map((i) => i.field)).toEqual(['playable']);
    expect(e[0]!.message).toMatch(/“Can be played” is set to a mix that is none of its choices: the two settings go together, as the game sets up spies only/);
    expect((fieldLabel('civilization', 'playable') ?? fieldLabel('tweak', 'playable'))?.hint).toMatch(/neither people nor computer players/);
  });

  it('a city look that is none of the sets: one error, on a change and on a new city-state', () => {
    const look = { ArtStyleType: 'ARTSTYLE_POLYNESIAN', ArtStyleSuffix: '_AMER', ArtStylePrefix: 'AFRICAN' };
    const t = change('cityState', 'MINOR_CIV_RIGA', (x) => (x.columns = look));
    expect(errors(projectOf(t), t.id).map((i) => i.field)).toEqual(['cityLook']);
    const c = { ...newCityState('Mixed'), columns: { ...newCityState('Mixed').columns, ...look } };
    expect(errors(projectOf(c), c.id).map((i) => i.field)).toEqual(['cityLook']);
  });
});

describe('a global rule that changes nothing, or a divisor at 0, is told on validation', () => {
  const rules = (columns: Record<string, number | string>) => {
    const t = newTweak('Rules');
    t.area = 'defines';
    t.row = { existing: '' };
    t.columns = columns;
    return t;
  };
  const said = (columns: Record<string, number | string>) => {
    const t = rules(columns);
    return issues(projectOf(t), t.id).map((i) => [i.severity, i.field, i.message.replace(/^“Rules”: /, '')]);
  };

  it('a rule never used, read only by a screen or by the program: a warning, named by its title', () => {
    expect(said({ BASE_RESEARCH_RATE: 2 })).toEqual([['warning', 'BASE_RESEARCH_RATE', '“Base research rate (no effect)” (Modders: BASE_RESEARCH_RATE) does nothing in the game: it is loaded, but no game code reads it. Remove it unless you want it for another mod.']]);
    expect(said({ DOF_EXPIRATION_TIME: 40 })[0]?.[0]).toBe('warning');
    expect(said({ DOF_EXPIRATION_TIME: 40 })[0]?.[2]).toMatch(/only a screen reads it/);
    expect(said({ QUICKSAVE: 'Fast' })[0]?.[2]).toMatch(/only a part of the game outside its rules reads it/);
    expect(said({ COMBAT_DAMAGE: 30 })[0]?.[2]).toMatch(/nothing in the game lets it change anything/);
  });

  it('a rule the game writes over when it loads: an error', () => {
    expect(said({ NUM_CITY_PLOTS: 40 })).toEqual([['error', 'NUM_CITY_PLOTS', expect.stringMatching(/^“.+\(fixed by the game\)” \(Modders: NUM_CITY_PLOTS\) cannot be changed: the game writes its own value over a mod’s when it loads\. Remove it\.$/)]]);
  });

  it('a rule the game uses, or one only map scripts read: nothing said', () => {
    expect(said({ MIN_CITY_RANGE: 2, LAKE_PLOT_RAND: 20 })).toEqual([]);
  });

  it('0 in any divisor is an error; other values pass', () => {
    for (const name of ['GOLD_PURCHASE_VISIBLE_DIVISOR', 'BUILDING_SALE_DIVISOR', 'MOVE_DENOMINATOR', 'MINOR_CIV_GOLD_GIFT_VISIBLE_DIVISOR']) {
      expect(said({ [name]: 0 }), name).toEqual([['error', name, expect.stringMatching(/is 0, but it must be at least 1: the game divides by it/)]]);
      expect(said({ [name]: 5 }).filter(([sev]) => sev === 'error'), name).toEqual([]);
    }
  });

  it('a divisor whose game name does not say so, one that needs at least 2, and one that breaks upkeep', () => {
    // Diplomacy's opinion and deal divisors (CvDiplomacyAI.cpp 21481-21946; CvDealAI.cpp 1017, 1146).
    for (const name of ['BROKEN_EXPANSION_PROMISE_PER_OPINION_WEIGHT', 'DEAL_VALUE_PER_OPINION_WEIGHT', 'COMMON_FOE_VALUE_PER_OPINION_WEIGHT', 'EACH_GOLD_PER_TURN_VALUE_PERCENT']) {
      expect(said({ [name]: 0 }), name).toEqual([['error', name, expect.stringMatching(/is 0, but it must be at least 1: the game divides by it\. Type 1 or more/)]]);
      expect(said({ [name]: 1 }), name).toEqual([]);
    }
    // Shrunk before the division: 1 becomes 0 (CvPlayer.cpp 23629-23631, 23682; CvGame.cpp 7624-7630).
    for (const name of ['SETTLER_EVALUATION_DISTANCE', 'PROGRESS_POPUP_TURN_FREQUENCY']) {
      for (const value of [0, 1, -1]) {
        expect(said({ [name]: value }), `${name} ${value}`).toEqual([['error', name, expect.stringMatching(new RegExp(`is ${value}, but it must be at least 2: the game divides by it, .+\\. Type 2 or more, or remove it`))]]);
      }
      expect(said({ [name]: 2 }), name).toEqual([]);
    }
    // A division of decimals: 0 gives infinity, so unit upkeep breaks; the game does not stop (CvTreasury.cpp 569, 633).
    const upkeep = said({ UNIT_MAINTENANCE_GAME_EXPONENT_DIVISOR: 0 });
    expect(upkeep).toEqual([['error', 'UNIT_MAINTENANCE_GAME_EXPONENT_DIVISOR', expect.stringMatching(/is 0, but it must be at least 1: the game divides by it, and 0 breaks unit upkeep/)]]);
    expect(upkeep[0]![2]).not.toMatch(/stops? working/);
  });

  it('more divisors, a signed "at least 2", and whole numbers', async () => {
    // Hit points, missionary pressure and weeks per month are divided by (CvUnit.cpp 2806; CvDiplomacyAI.cpp 6609;
    // CvTradeClasses.cpp 4082; CvGameCoreUtils.cpp 962).
    for (const name of ['MAX_HIT_POINTS', 'MAX_CITY_HIT_POINTS', 'RELIGION_MISSIONARY_PRESSURE_MULTIPLIER', 'WEEKS_PER_MONTHS']) {
      expect(said({ [name]: 0 }), name).toEqual([['error', name, expect.stringMatching(/is 0, but it must be at least 1: the game divides by it/)]]);
    }
    // A Settler's distance below 0 reaches 0 as the turns add to it (CvPlayer.cpp 23614): refused.
    for (const value of [-2, -5]) {
      expect(said({ SETTLER_EVALUATION_DISTANCE: value }), String(value)).toEqual([['error', 'SETTLER_EVALUATION_DISTANCE', expect.stringMatching(new RegExp(`is ${value}, but it must be at least 2: .+ a number below 0, reaches 0\\.`))]]);
    }
    // The game reads most rules as whole numbers (getDefineINT): a fraction is cut, so it is refused with what it becomes.
    expect(said({ MOVE_DENOMINATOR: 0.5 })).toEqual([['error', 'MOVE_DENOMINATOR', expect.stringMatching(/is 0\.5, but the game reads this rule as a whole number only: 0\.5 is read as 0\. Type a whole number\./)]]);
    expect(said({ BUILDING_SALE_DIVISOR: -0.4 })[0]?.[2]).toMatch(/whole number only: -0\.4 is read as 0/);
    expect(said({ MIN_CITY_RANGE: 2.5 })[0]?.[2]).toMatch(/2\.5 is read as 2/);
    // One read as a decimal takes a fraction.
    expect(said({ CITY_GROWTH_EXPONENT: 1.7 })).toEqual([]);
    // Every rule read as a whole number has a whole game value; every one read as a decimal is not one of them.
    const { BROWSE_RULES, ruleReadsWholeNumbers } = await import('../src/core/schema/ruleTopics');
    expect(BROWSE_RULES.filter((r) => ruleReadsWholeNumbers(r.name) && r.value !== '' && Number.isFinite(Number(r.value)) && !Number.isInteger(Number(r.value))).map((r) => r.name)).toEqual([]);
    expect(ruleReadsWholeNumbers('CITY_GROWTH_EXPONENT')).toBe(false);
  });

  it('0 in a divisor the game never reads is no error: it is said to do nothing', () => {
    expect(said({ WAR_QUEST_UNITS_TO_KILL_DIVISOR: 0 })).toEqual([['warning', 'WAR_QUEST_UNITS_TO_KILL_DIVISOR', expect.stringMatching(/does nothing in the game: it is loaded, but no game code reads it/)]]);
  });

  it('0 in a divisor the game guards is no error, and its hint does not say "at least 1" (CvTradeClasses.cpp 1865-1869)', async () => {
    const { GUARDED_DIVISORS, BROWSE_RULES, ruleHint } = await import('../src/core/schema/ruleTopics');
    expect([...GUARDED_DIVISORS.keys()]).toEqual(['INTERNATIONAL_TRADE_CITY_GPT_DIVISOR']);
    expect(said({ INTERNATIONAL_TRADE_CITY_GPT_DIVISOR: 0 })).toEqual([]);
    const guarded = BROWSE_RULES.find((r) => r.name === 'INTERNATIONAL_TRADE_CITY_GPT_DIVISOR')!;
    expect(ruleHint(guarded)).not.toContain('At least 1');
    expect(ruleHint(guarded)).toContain('0 is read as 1.');
    const unused = BROWSE_RULES.find((r) => r.name === 'WAR_QUEST_UNITS_TO_KILL_DIVISOR')!;
    expect(ruleHint(unused)).not.toContain('At least 1');
  });

  it('a wrong value names the rule by its title too', () => {
    expect(said({ MIN_CITY_RANGE: 'far' })[0]?.[2]).toMatch(/^“No new city within this many tiles of another” \(Modders: MIN_CITY_RANGE\) takes a number/);
  });
});

describe('the global rules in the settings index, and one word source', () => {
  it('one box per browsed rule, keyed by its game name, in the page’s words', async () => {
    const { BROWSE_RULES, ruleHint, ruleTitle, ruleTitleByName } = await import('../src/core/schema/ruleTopics');
    const rules = allSettings().filter((s) => s.owner === 'tweak:defines');
    expect(rules.length).toBe(BROWSE_RULES.length);
    const min = rules.find((s) => s.column === 'MIN_CITY_RANGE')!;
    expect(min).toMatchObject({ id: 'tweak:defines/Defines.MIN_CITY_RANGE', kind: 'tweak', area: 'defines', fieldKeys: ['MIN_CITY_RANGE'], record: 'columns', labelSource: 'hand' });
    const rule = BROWSE_RULES.find((r) => r.name === 'MIN_CITY_RANGE')!;
    expect([min.label, min.hint, min.said]).toEqual([ruleTitle(rule), ruleHint(rule, { game: true }), ruleTitleByName('MIN_CITY_RANGE')]);
    // A title worded by hand is "hand" (also one that has a family template); a rule still on the
    // hand-words allow-list is "generated" (read from the fixture, not from the expression settings.ts uses).
    expect(rules.find((s) => s.column === 'OPINION_THRESHOLD_FAVORABLE')!.labelSource).toBe('hand');
    const stillGenerated = (JSON.parse(readFileSync(join(__dirname, 'fixtures/surface-reach-allow.json'), 'utf8')) as { hLabel: string[] }).hLabel[0];
    if (stillGenerated) expect(rules.find((s) => s.id === stillGenerated)!.labelSource).toBe('generated');
  });

  it('the table browser names a rule by the same title', async () => {
    const { nameOfRow } = await import('../src/renderer/src/tableBrowser');
    const { ruleTitleByName } = await import('../src/core/schema/ruleTopics');
    expect(nameOfRow('Defines', { Name: 'MIN_CITY_RANGE', Value: '3' })).toBe(ruleTitleByName('MIN_CITY_RANGE'));
  });
});

describe('the rule readers are checked with the game database', () => {
  it('check:civ5db runs define-readers --check, which fails without the sources unless skipped on purpose', async () => {
    const { readFileSync } = await import('node:fs');
    const { spawnSync } = await import('node:child_process');
    const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
    expect(scripts['check:civ5db']).toContain('node tools/define-readers.mjs --check');
    const env = { ...process.env, CIV5_DLL_SOURCE: '/nonexistent-dll-source', CIV5_ASSETS: '/nonexistent-assets' };
    expect(spawnSync('node', ['tools/define-readers.mjs', '--check'], { env, encoding: 'utf8' }).status).toBe(1);
    expect(spawnSync('node', ['tools/define-readers.mjs', '--check', '--skip-if-absent'], { env, encoding: 'utf8' }).status).toBe(0);
    expect(spawnSync('node', ['tools/define-readers.mjs', '--check'], { env: { ...env, DEFINE_READERS_SKIP: '1' }, encoding: 'utf8' }).status).toBe(0);
  });
});
