/**
 * A leader's own diplomacy lines (Diplomacy_Responses). How the game reads the table is in
 * docs/reference/game-code/diplomacy-lines.md: the game's query (CvGame::GetDiploResponse) takes the rows of the
 * leader and the shared GENERIC rows for a situation, and every English text key matching each row's Response with SQL
 * LIKE. These tests run that very query on the modded database.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newCivilization, newProject, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { leaderTypeName } from '../src/core/ids';
import { childTableSpec, describeChildRow } from '../src/core/schema/childTables';
import { itemView, viewContext } from '../src/core/itemView';
import { componentMethodsUsed } from '../src/core/methodCatalog';
import {
  gameLinesOf,
  gapProblem,
  likeMatches,
  NEVER_SAID,
  SILENT_WHEN_EMPTY,
  silentWhenEmpty,
  SITUATIONS,
  ENGINE_ASKS,
  situationNote,
  isGameResponse,
  sharedLines,
  sharedLineStats,
} from '../src/core/schema/diplomacy';
import { editPastingLines, pastedLines } from '../src/core/schema/childTables/present';
import { freshRealDb, modUpdateFiles, applyUpdateFiles } from './support/civ5dbState';
import type { ChildRow, CivilizationComponent, ModComponent, ModProject, TweakComponent } from '../src/core/types';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Diplomacy', 'Test');
  p.components.push(...components);
  return p;
};
const lines = (...rows: [string, string][]): { added: ChildRow[] } => ({ added: rows.map(([t, w]) => ({ ResponseType: `RESPONSE_${t}`, Response: w })) });
const civWith = (name: string, leader: string, rows: [string, string][]): CivilizationComponent => {
  const c = newCivilization(name);
  c.ext.leader.name = leader;
  c.lists = { ...(c.lists ?? {}), Civilization_CityNames: { added: [{ CityName: name }] }, Diplomacy_Responses: lines(...rows) };
  return c;
};
const leaderChange = (leader: string, edit: { added?: ChildRow[]; removed?: ChildRow[] }, name = `${leader} words`): TweakComponent => {
  const t = newTweak(name);
  t.area = 'leader';
  t.row = { existing: leader };
  t.lists = { Diplomacy_Responses: edit };
  return t;
};
const issuesOf = (p: ModProject, c: ModComponent) => validateProject(p).filter((i) => i.componentId === c.id);
const csvTypes = () =>
  readFileSync(join(__dirname, '../docs/reference/civ5db/Diplomacy_Responses.csv'), 'utf8')
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split(',')[1]!);

/** The game's own query (CvGame.cpp 5331), run on the database as the mod leaves it: each tag once per Bias. */
const GAME_QUERY = "select Tag, Bias from Diplomacy_Responses, Language_en_US where (LeaderType = ? or LeaderType = 'GENERIC') and ResponseType = ? and Tag like Response";
function modded(project: ModProject) {
  const db = freshRealDb();
  const errors = applyUpdateFiles(db, modUpdateFiles(project));
  expect(errors).toEqual([]);
  return {
    pool: (leader: string, type: string) => (db.prepare(GAME_QUERY).all(leader, type) as { Tag: string; Bias: number }[]).flatMap((r) => Array<string>(r.Bias).fill(r.Tag)),
    text: (tag: string) => (db.prepare('select Text from Language_en_US where Tag = ?').get(tag) as { Text: string } | undefined)?.Text,
    close: () => db.close(),
  };
}

describe('the situations, from the game', () => {
  it('every situation of the game’s rows is worded, said or never said, once', () => {
    const all = [...SITUATIONS, ...NEVER_SAID].map((s) => s.type);
    expect(all.filter((t, i) => all.indexOf(t) !== i)).toEqual([]);
    expect([...new Set(csvTypes())].filter((t) => !all.includes(t))).toEqual([]);
    // 199 the code asks for, and 5 the game's trade screen asks for through the engine (as far as is known); 29 it
    // never does (28 with a case in the code, one only in the game's rows).
    expect(SITUATIONS.length).toBe(204);
    expect(SITUATIONS.filter((s) => ENGINE_ASKS.includes(s.type))).toHaveLength(5);
    expect(NEVER_SAID.length).toBe(29);
    for (const s of [...SITUATIONS, ...NEVER_SAID]) expect(s.label, s.type).not.toMatch(/RESPONSE_|TXT_KEY_|LEADER_/);
  });

  it('LIKE is the game’s: % any run, _ any one character, letters in either case', () => {
    expect(likeMatches('TXT_KEY_A%', 'TXT_KEY_A_1')).toBe(true);
    expect(likeMatches('TXT_KEY_A%', 'txt_key_a')).toBe(true);
    expect(likeMatches('TXT_KEY_A_B', 'TXT_KEY_AXB')).toBe(true);
    expect(likeMatches('TXT_KEY_A_B', 'TXT_KEY_A_BC')).toBe(false);
    expect(likeMatches('TXT_KEY_A.B', 'TXT_KEY_AXB')).toBe(false);
  });

  it('the situations with no shared line are the first meeting and defeat, worked out from the game’s rows and text', () => {
    expect(silentWhenEmpty().map((s) => s.type)).toEqual([...SILENT_WHEN_EMPTY]);
    expect(sharedLines('RESPONSE_GREETING_NEUTRAL_HELLO')).toBeGreaterThan(0);
    expect(situationNote('RESPONSE_FIRST_GREETING')).toMatch(/says nothing/);
    expect(situationNote('RESPONSE_MINOR_CIV_COMPETITION')).toMatch(/\{1_Name\} with the city-state’s name/);
  });

  it('a game leader’s rows are kept rows of a change, worded by how many lines they give', () => {
    const t = leaderChange('LEADER_ALEXANDER', {});
    const kept = itemView(t, viewContext(projectOf(t), '')).keptRows('Diplomacy_Responses');
    expect(kept).toHaveLength(10);
    const spec = childTableSpec('Diplomacy_Responses')!;
    const first = kept.find((r) => r.ResponseType === 'RESPONSE_FIRST_GREETING')!;
    expect(gameLinesOf(String(first.Response))).toBe(3);
    expect(describeChildRow(spec, first)).toBe('When you first meet: the game’s own 3 lines');
    // Their words come from the user's own game, read at run time (here, invented lines in its place).
    expect(spec.keptWords!(first, { [String(first.Response)]: ['One.', 'Two.', 'Three.'] })).toEqual(['One.', 'Two.', 'Three.']);
    expect(spec.keptWords!(first, undefined)).toEqual([]);
    expect(spec.keptQuiet!(first)).toBe(false);
    // A DLC leader's other rows name text the game does not have: they give nothing, which the line says.
    const boudicca = itemView(leaderChange('LEADER_BOUDICCA', {}), viewContext(undefined, '')).keptRows('Diplomacy_Responses');
    expect(boudicca.filter((r) => gameLinesOf(String(r.Response)) === 0)).toHaveLength(8);
    expect(describeChildRow(spec, boudicca.find((r) => r.ResponseType === 'RESPONSE_REQUEST')!)).toMatch(/adds nothing/);
  });
});

describe('a new leader’s lines', () => {
  it('one row per line, its words under a key of their own, found by the game’s query', () => {
    const civ = civWith('Atlantis', 'Poseidon', [
      ['FIRST_GREETING', 'Welcome to the deep.'],
      ['FIRST_GREETING', 'The tide brings you.'],
      ['DEFEATED', 'The sea takes us back.'],
      ['GREETING_NEUTRAL_HELLO', 'Speak.'],
    ]);
    const p = projectOf(civ);
    const leader = leaderTypeName(civ, '');
    const xml = generateMod(p).files.map((f) => f.content).join('\n');
    expect(xml).toContain(`<LeaderType>${leader}</LeaderType>`);
    // One row per line, Bias left to the table's default of 1.
    const rowsXml = /<Diplomacy_Responses>([\s\S]*?)<\/Diplomacy_Responses>/.exec(xml)![1]!;
    expect(rowsXml.match(/<Row>/g)).toHaveLength(4);
    expect(rowsXml).not.toMatch(/<Bias>/);
    const db = modded(p);
    try {
      const greeting = db.pool(leader, 'RESPONSE_FIRST_GREETING');
      // Its own two lines, and nothing shared (the game has none for a first meeting).
      expect(greeting.map((t) => db.text(t)).sort()).toEqual(['The tide brings you.', 'Welcome to the deep.']);
      expect(greeting.every((t) => /^TXT_KEY_LEADER_POSEIDON_RESPONSE__\d+$/.test(t))).toBe(true);
      // A neutral greeting: its line mixed with the game's shared ones, each as likely.
      const hello = db.pool(leader, 'RESPONSE_GREETING_NEUTRAL_HELLO');
      expect(hello.filter((t) => db.text(t) === 'Speak.')).toHaveLength(1);
      expect(hello.length).toBe(1 + sharedLines('RESPONSE_GREETING_NEUTRAL_HELLO'));
      // Another leader never says them.
      expect(db.pool('LEADER_ALEXANDER', 'RESPONSE_FIRST_GREETING').some((t) => t.includes('POSEIDON'))).toBe(false);
    } finally {
      db.close();
    }
  });

  it('a situation left empty keeps the game’s behaviour: the shared lines, or nothing for a first meeting', () => {
    const civ = civWith('Atlantis', 'Poseidon', []);
    const p = projectOf(civ);
    const db = modded(p);
    try {
      expect(db.pool(leaderTypeName(civ, ''), 'RESPONSE_FIRST_GREETING')).toEqual([]);
      expect(db.pool(leaderTypeName(civ, ''), 'RESPONSE_DEFEATED')).toEqual([]);
      expect(db.pool(leaderTypeName(civ, ''), 'RESPONSE_GREETING_NEUTRAL_HELLO').length).toBe(sharedLines('RESPONSE_GREETING_NEUTRAL_HELLO'));
    } finally {
      db.close();
    }
    // Validation says what that means, for the two with no shared line.
    const said = issuesOf(p, civ).filter((i) => i.field === 'Diplomacy_Responses');
    expect(said.map((i) => i.severity)).toEqual(['warning']);
    expect(said[0]!.message).toMatch(/no line for “When you first meet” or “When you defeat them”.*says nothing/);
    // Lines for both: no warning.
    const full = civWith('Atlantis', 'Poseidon', [
      ['FIRST_GREETING', 'Hello.'],
      ['DEFEATED', 'Farewell.'],
    ]);
    expect(issuesOf(projectOf(full), full).filter((i) => i.field === 'Diplomacy_Responses')).toEqual([]);
  });

  it('the keys stay the same from one export to the next, and differ per line', () => {
    const civ = civWith('Atlantis', 'Poseidon', [
      ['FIRST_GREETING', 'One.'],
      ['FIRST_GREETING', 'Two.'],
    ]);
    const keys = (p: ModProject) => generateMod(p).likeKeys!.map((k) => k.tag);
    expect(keys(projectOf(civ))).toEqual(['TXT_KEY_LEADER_POSEIDON_RESPONSE__1', 'TXT_KEY_LEADER_POSEIDON_RESPONSE__2']);
    expect(keys(projectOf(civ))).toEqual(keys(projectOf(structuredClone(civ))));
    // With an identifier prefix the keys carry it, as the leader's Type does.
    const p = projectOf(civ);
    p.properties.typePrefix = 'ATL';
    expect(keys(p)[0]).toBe(`TXT_KEY_${leaderTypeName(civ, 'ATL')}_RESPONSE__1`);
  });

  it('checks: a situation the game never asks for, a gap it does not fill, empty words, a line twice', () => {
    const civ = civWith('Atlantis', 'Poseidon', [
      ['FIRST_GREETING', 'Hello {1_Name}.'],
      ['DEFEATED', 'Bye.'],
      ['SUSPECT_YOU_OF_SPYING', 'I see you.'],
      ['MINOR_CIV_COMPETITION', 'Leave {1_CityState} alone, {2_Who}.'],
      ['GREETING_NEUTRAL_HELLO', ''],
      ['GREETING_POLITE_HELLO', 'Hi.'],
      ['GREETING_POLITE_HELLO', 'Hi.'],
    ]);
    // Each row's problem goes to its situation's heading (Go to lands there).
    const got = issuesOf(projectOf(civ), civ).filter((i) => i.field?.startsWith('Diplomacy_Responses'));
    // ... on the line at fault (its place among the lines added), Go to falling back to the heading.
    expect(got.find((i) => /Hello \{1_Name\}/.test(i.message))!.field).toBe('Diplomacy_Responses.RESPONSE_FIRST_GREETING.0');
    const text = got.map((i) => `${i.severity}: ${i.message}`).join('\n');
    expect(text).toMatch(/warning: .*When you first meet: “Hello \{1_Name\}\.”\): \{1_Name\}: the game puts no name into the lines of this situation\. Remove it\./);
    expect(text).toMatch(/warning: .*nothing known in the game ever asks for this situation/);
    expect(text).toMatch(/warning: .*\{2_Name\}: the game fills only \{1_Name\} with the city-state’s name here/);
    expect(text).toMatch(/error: .*an entry has no words/);
    expect(text).toMatch(/error: .*is there twice/);
    expect(gapProblem('RESPONSE_DECLARATION_PROTECT_CITY_STATE', '{1_A} {@2_B}')).toBeUndefined();
    // No code a beginner should not see.
    expect(text).not.toMatch(/RESPONSE_|TXT_KEY_|LEADER_/);
  });

  it('is counted by the method catalogue and worded in "What this mod does"', () => {
    const civ = civWith('Atlantis', 'Poseidon', [['FIRST_GREETING', 'Welcome to the deep.']]);
    expect(componentMethodsUsed(civ).map((m) => m.id)).toContain('civ.leader_words');
    const words = generateMod(projectOf(civ)).explain.flatMap((e) => e.details).join('\n');
    expect(words).toContain('What the leader says: When you first meet: “Welcome to the deep.”');
  });
});

describe('a change to a game leader’s lines', () => {
  it('adds lines beside the game’s, or replaces a situation by removing the game’s row', () => {
    const add = leaderChange('LEADER_ALEXANDER', lines(['GREETING_NEUTRAL_HELLO', 'Greetings from Pella.']));
    const replace = leaderChange(
      'LEADER_WASHINGTON',
      { ...lines(['FIRST_GREETING', 'Welcome to the Union.']), removed: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%' }] },
      'Washington words'
    );
    const p = projectOf(add, replace);
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const db = modded(p);
    try {
      const hello = db.pool('LEADER_ALEXANDER', 'RESPONSE_GREETING_NEUTRAL_HELLO');
      expect(hello.map((t) => db.text(t))).toContain('Greetings from Pella.');
      // Alexander's own and the shared lines are still there.
      expect(hello.length).toBe(1 + gameLinesOf('TXT_KEY_LEADER_ALEXANDER_GREETING_NEUTRAL_HELLO%') + sharedLines('RESPONSE_GREETING_NEUTRAL_HELLO'));
      expect(db.pool('LEADER_WASHINGTON', 'RESPONSE_FIRST_GREETING').map((t) => db.text(t))).toEqual(['Welcome to the Union.']);
    } finally {
      db.close();
    }
  });

  it('removing a first greeting with nothing in its place warns that the leader says nothing', () => {
    const t = leaderChange('LEADER_WASHINGTON', { removed: [{ ResponseType: 'RESPONSE_FIRST_GREETING', Response: 'TXT_KEY_LEADER_WASHINGTON_FIRSTGREETING%' }] });
    const said = issuesOf(projectOf(t), t).filter((i) => i.field === 'Diplomacy_Responses');
    expect(said.map((i) => i.message)).toEqual([expect.stringMatching(/no line for “When you first meet”/)]);
  });
});

describe('key clashes the game’s loose matching would cause', () => {
  it('two leaders whose keys differ only where one has "_" share their lines: an error', () => {
    // "A B" is LEADER_A_B and "AXB" LEADER_AXB: the first key, read as a pattern, matches the second.
    const one = civWith('Ays', 'A B', [['FIRST_GREETING', 'One.']]);
    const two = civWith('Bees', 'AXB', [['FIRST_GREETING', 'Two.']]);
    const errors = validateProject(projectOf(one, two)).filter((i) => /What the leader says/.test(i.message) && i.severity === 'error');
    expect(errors.map((i) => i.componentId)).toContain(one.id);
    expect(errors[0]!.message).toMatch(/also fits another text of this mod.*Rename the leader\./);
    // Go to opens the leader's name, which the key is made from.
    expect(errors[0]!.field).toBe('ext.leader.name');
    expect(errors[0]!.message).not.toMatch(/TXT_KEY_/);
  });

  it('a key a game row’s pattern matches would be said by that leader: an error', () => {
    // A leader named so its key starts with Alexander's first-greeting pattern.
    const civ = civWith('Copycat', 'Alexander Firstgreeting', [['FIRST_GREETING', 'Hm.']]);
    const errors = validateProject(projectOf(civ)).filter((i) => /What the leader says/.test(i.message) && i.severity === 'error');
    expect(errors.map((i) => i.message)).toEqual([expect.stringMatching(/fits the game’s own pattern for what the leader of Greece says \(“When you first meet”\)/)]);
  });

  it('a clash the identifier prefix makes says the prefix can be changed', () => {
    // A prefix of DENOUNCE makes a change's key start like the shared pattern TXT_KEY_DENOUNCE%.
    const t = leaderChange('LEADER_ALEXANDER', lines(['GREETING_NEUTRAL_HELLO', 'Hello.']), 'Alex');
    const p = projectOf(t);
    p.properties.typePrefix = 'DENOUNCE';
    const errors = validateProject(p).filter((i) => /What the leader says/.test(i.message) && i.severity === 'error');
    // Every key the change writes (its line and its own name key) is caught by the shared pattern: the fix is the prefix.
    expect(errors.length).toBeGreaterThan(0);
    for (const e of errors) expect(e.message).toMatch(/every leader says \(“Denouncing you”\).*Rename this change, or change the identifier prefix in Mod properties\./);
    expect(errors[0]!.field).toBe('name');
  });

  it('an ordinary project has none', () => {
    const civ = civWith('Atlantis', 'Poseidon', [['FIRST_GREETING', 'Hello.'], ['DEFEATED', 'Bye.']]);
    expect(validateProject(projectOf(civ)).filter((i) => i.severity === 'error')).toEqual([]);
  });
});

describe('headings, and words that only look like a key', () => {
  it('a heading on a change says the game leader keeps its own lines; on a new leader that it says nothing', () => {
    const t = leaderChange('LEADER_ALEXANDER', {});
    const kept = itemView(t, viewContext(projectOf(t), '')).keptRows('Diplomacy_Responses');
    expect(situationNote('RESPONSE_FIRST_GREETING', kept)).toMatch(/own 3 lines in the game, listed above, stay unless you remove them/);
    expect(situationNote('RESPONSE_FIRST_GREETING', kept)).not.toMatch(/says nothing/);
    expect(situationNote('RESPONSE_FIRST_GREETING', [])).toMatch(/says nothing/);
    expect(situationNote('RESPONSE_TRADE_AI_MAKES_OFFER', [])).toMatch(/trade screen asks for this, as far as is known/);
  });

  it('words typed half-way to a key stay words, so their box is not taken away', () => {
    expect(isGameResponse('TXT_KEY_A')).toBe(false);
    expect(isGameResponse('TXT_KEY_LEADER_ALEXANDER_FIRSTGREETING%')).toBe(true);
  });

  it('a line’s “How often” is written as its Bias (CvGame.cpp 5331-5362)', () => {
    const civ = civWith('Atlantis', 'Poseidon', [['FIRST_GREETING', 'Hi.'], ['DEFEATED', 'Bye.']]);
    civ.lists!.Diplomacy_Responses!.added![0]!.Bias = 5;
    // The box is offered: no warning that it is left to the game.
    expect(issuesOf(projectOf(civ), civ).filter((i) => /Bias|How often/.test(i.message))).toEqual([]);
  });
});

describe('many lines, names in a game pattern and pasted lists', () => {
  it('408 lines are checked in a few ms: the clash check indexes both sides', () => {
    const big = civWith('Atlantis', 'Poseidon', SITUATIONS.flatMap((s) => [[s.type.replace('RESPONSE_', ''), 'First line here.'], [s.type.replace('RESPONSE_', ''), 'Second line here.']] as [string, string][]));
    const none = civWith('Atlantis', 'Poseidon', [['FIRST_GREETING', 'Hi.'], ['DEFEATED', 'Bye.']]);
    const time = (c: CivilizationComponent) => {
      const p = projectOf(c);
      const g = generateMod(p);
      validateProject(p, g);
      const runs: number[] = [];
      for (let i = 0; i < 5; i++) {
        const s = performance.now();
        validateProject(p, g);
        runs.push(performance.now() - s);
      }
      return runs.sort((a, b) => a - b)[2]!;
    };
    expect(big.lists!.Diplomacy_Responses!.added).toHaveLength(408);
    // The lines' own cost over a civilization with two: about 4 ms (it was about 3.5 ms a line, 1.7 s for all).
    expect(time(big) - time(none)).toBeLessThan(20);
  });

  it('a change’s own name key in a game leader’s pattern is an error, with the fix and Go to on its name', () => {
    // A change named "Defeated" to Alexander that renames him writes TXT_KEY_LEADER_ALEXANDER_DEFEATED_5CAM_NAME, which
    // Alexander's defeat pattern TXT_KEY_LEADER_ALEXANDER_DEFEATED% takes: he would say his new name when defeated.
    const t = newTweak('Defeated');
    t.area = 'leader';
    t.row = { existing: 'LEADER_ALEXANDER' };
    t.texts = { Description: 'Alexander the Great' };
    const errors = validateProject(projectOf(t)).filter((i) => i.componentId === t.id && i.severity === 'error');
    expect(errors.map((i) => [i.field, i.message])).toEqual([['name', expect.stringMatching(/one of its texts fits the game’s own pattern for what the leader of Greece says \(“When you defeat them”\).*Rename this change\./)]]);
  });

  it('a new leader named so its name key falls in a game pattern is an error on the leader’s name, lines or none', () => {
    const civ = civWith('Copy', 'Alexander Defeated', []);
    const errors = validateProject(projectOf(civ)).filter((i) => i.componentId === civ.id && i.severity === 'error');
    expect(errors.map((i) => [i.field, i.message])).toEqual([['ext.leader.name', expect.stringMatching(/the leader of Greece says \(“When you defeat them”\).*Rename the leader\./)]]);
  });

  it('a text key or pattern typed as words is refused; words with % stay words', () => {
    const civ = civWith('Atlantis', 'Poseidon', [
      ['FIRST_GREETING', 'TXT_KEY_L%'],
      ['DEFEATED', 'I give you 50% of my gold.'],
    ]);
    const got = issuesOf(projectOf(civ), civ).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(got).toEqual([expect.stringMatching(/look like the name of a game text.*Type the words the leader says/)]);
    expect(isGameResponse('I give you 50% of my gold.')).toBe(false);
    expect(isGameResponse('TXT_KEY_L%')).toBe(false);
  });

  it('the shared lines held twice are counted once and said to come up twice as often', () => {
    const twice = SITUATIONS.filter((s) => {
      const x = sharedLineStats(s.type);
      return x.weight > x.lines;
    });
    expect(twice).toHaveLength(39);
    expect(sharedLineStats('RESPONSE_CAUGHT_YOUR_SPY')).toEqual({ lines: 2, weight: 4 });
    expect(situationNote('RESPONSE_CAUGHT_YOUR_SPY')).toMatch(/its 2 shared lines for this, which every leader says, each twice as often as a line of your own/);
  });

  it('a pasted list becomes a line each, after the box it went into', () => {
    const spec = childTableSpec('Diplomacy_Responses')!;
    expect(pastedLines('One.\r\n\r\n  Two.\nThree.  ')).toEqual(['One.', 'Two.', 'Three.']);
    const edit = { added: [{ ResponseType: 'RESPONSE_REQUEST', Response: 'A' }, { ResponseType: 'RESPONSE_DEMAND', Response: 'B' }] };
    const done = editPastingLines(spec, edit, 0, 'One.', ['Two.', 'Three.']);
    expect(done.last).toBe(2);
    expect(done.edit.added!.map((r) => `${r.ResponseType}:${r.Response}`)).toEqual(['RESPONSE_REQUEST:One.', 'RESPONSE_REQUEST:Two.', 'RESPONSE_REQUEST:Three.', 'RESPONSE_DEMAND:B']);
  });

  it('labels: a city-state you protect, the turn the war began, one tense', () => {
    const label = (t: string) => [...SITUATIONS, ...NEVER_SAID].find((s) => s.type === `RESPONSE_${t}`)!.label;
    expect(label('WE_ATTACKED_YOUR_MINOR')).toBe('Telling you they attacked a city-state you protect');
    expect(label('TOO_SOON_NO_PEACE')).toBe('Refusing peace on the turn the war began');
    for (const s of [...SITUATIONS, ...NEVER_SAID]) expect(s.label, s.type).not.toMatch(/\b(voted|did not|destroyed)\b/);
  });

  it('an unknown situation’s code is only in the aside, and a removed game row is said in words', () => {
    const civ = civWith('Atlantis', 'Poseidon', [['FIRST_GREETING', 'Hi.'], ['DEFEATED', 'Bye.']]);
    civ.lists!.Diplomacy_Responses!.added!.push({ ResponseType: 'RESPONSE_NOT_A_THING', Response: 'Huh.' });
    const msg = issuesOf(projectOf(civ), civ).find((i) => /one the game does not have/.test(i.message))!.message;
    expect(msg.replace(/\(Modders: [^)]*\)/, '')).not.toMatch(/RESPONSE_|TXT_KEY_/);
    const t = leaderChange('LEADER_ALEXANDER', { removed: [{ ResponseType: 'RESPONSE_GREETING_NEUTRAL_HELLO', Response: 'TXT_KEY_GENERIC_GREETING_NEUTRAL_HELLO%' }] });
    const none = issuesOf(projectOf(t), t).find((i) => /nothing to remove/.test(i.message))!.message;
    expect(none).toMatch(/Greeting you, neutral: the game’s own \d+ lines/);
    expect(none).not.toMatch(/TXT_KEY_/);
  });

});


describe('characters a text cannot hold', () => {
  it('a character XML cannot carry is refused in a name, a text or a line, with Go to on its box', () => {
    const civ = civWith('Atlantis', 'Poseidon', [
      ['FIRST_GREETING', 'Hello\u0001 there.'],
      ['DEFEATED', 'Bye.'],
    ]);
    civ.texts = { ...civ.texts, Civilopedia: 'History\u0007.' };
    civ.ext.leader.name = 'Pose￿idon';
    const errors = issuesOf(projectOf(civ), civ).filter((i) => /the box “/.test(i.message));
    expect(errors.map((i) => i.field).sort()).toEqual(['Diplomacy_Responses.RESPONSE_FIRST_GREETING.0', 'ext.leader.name', 'texts.Civilopedia']);
    expect(errors.every((i) => i.severity === 'error')).toBe(true);
    expect(errors.map((i) => i.message).join(' ')).toMatch(/at character 6, has an invisible control character \(U\+0001\) \(“Hello� there\.”\), which would be dropped when the mod is written\. Retype it\./);
    expect(errors.map((i) => i.message).join(' ')).toMatch(/the code U\+FFFF \(not a character\)/);
  });
});
